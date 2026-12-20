// Owner-scoped prompt-experiment run lifecycle
// (specs/prompt_experiment_ui/spec.md §4). The API resolves the owner from
// the caller's Cloudflare Access login, so calls carry no credentials of their own.

import type { GoldScoringExperimentSummary } from "@/lib/gold-scoring-api";
import { API_BASE_URL, apiFetch, apiUrl } from "@/lib/api-client";

const API_PREFIX = process.env.NEXT_PUBLIC_API_PREFIX ?? "/api/v1";

const joinPath = (...parts: string[]) => {
  const joined = parts
    .map((part) => part.trim().replace(/^\/+|\/+$/g, ""))
    .filter(Boolean)
    .join("/");
  return `/${joined}`;
};

const EXPERIMENT_PATH = joinPath(API_PREFIX, "gold_extraction", "experiment");
const EXPERIMENTS_LIST_PATH = joinPath(API_PREFIX, "gold_extraction", "experiments");
const DATASET_ITEMS_PATH = joinPath(API_PREFIX, "gold_extraction", "dataset_items");
const MANIFEST_PATH = joinPath(API_PREFIX, "gold_extraction", "manifest");
const OWNER_PATH = joinPath(API_PREFIX, "gold_extraction", "owner");

export type ExperimentRunStatus = "running" | "succeeded" | "failed";

export type ExperimentStartResult = {
  run_id: string;
  run_name: string;
};

export type ExperimentStatus = {
  status: ExperimentRunStatus;
  run_name: string;
  // The real Langfuse experiment id -- distinct from run_name, and what
  // the report endpoints actually key on. Only set once status has
  // reached "succeeded" (spec: owner-scoped experiment listing).
  langfuse_experiment_id: string | null;
  total_items: number;
  completed_items: number;
  error: string | null;
  paper_status: Record<string, PaperStatus>;
};

// specs/experiment_progress_detail/spec.md §1-§2: coarse phase derived
// from which tool the extraction agent is currently calling, not the raw
// tool name.
export type PaperPhase = "ocr" | "eligibility" | "extracting" | "finishing";
export type PaperRunStatus = "pending" | "in_flight" | "succeeded" | "failed";

export type PaperStatus = {
  status: PaperRunStatus;
  phase: PaperPhase | null;
  fields_done: number;
  fields_total: number | null;
  error: string | null;
};

export type StreamPaperEvent = { type: "paper"; paper_id: string } & PaperStatus;
export type StreamTerminalEvent = {
  type: "terminal";
  status: ExperimentRunStatus;
  error: string | null;
  langfuse_experiment_id: string | null;
};
export type StreamSnapshotEvent = {
  type: "snapshot";
  status: ExperimentRunStatus;
  error: string | null;
  paper_status: Record<string, PaperStatus>;
  langfuse_experiment_id: string | null;
};
export type StreamEvent = StreamPaperEvent | StreamTerminalEvent | StreamSnapshotEvent;

/** Thrown on a 401/403: the caller's login has no experiment owner. The
 * message is the API's reason, e.g. which email isn't set up. */
export class NoOwnerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NoOwnerError";
  }
}

async function errorDetail(response: Response): Promise<string> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await response.json();
    return body.detail ?? JSON.stringify(body);
  }
  // Non-JSON bodies are usually an HTML error page; don't show the markup.
  return `Request failed (HTTP ${response.status}).`;
}

async function ownerFetch(path: string, init?: RequestInit): Promise<Response> {
  const response = await apiFetch(`${API_BASE_URL}${path}`, init);
  if (response.status === 401 || response.status === 403) {
    throw new NoOwnerError(await errorDetail(response));
  }
  if (!response.ok) throw new Error(await errorDetail(response));
  return response;
}

/** The owner the caller's login acts as. */
export const fetchOwner = async (): Promise<string> => {
  const response = await ownerFetch(OWNER_PATH, { method: "GET" });
  const body = (await response.json()) as { owner: string };
  return body.owner;
};

export const startPromptExperiment = async (
  paperIds?: string[],
  runName?: string,
): Promise<ExperimentStartResult> => {
  // Omitted fields fall back server-side (all papers; timestamped name).
  const body: { paper_ids?: string[]; run_name?: string } = {};
  if (paperIds) body.paper_ids = paperIds;
  if (runName?.trim()) body.run_name = runName.trim();
  const response = await ownerFetch(EXPERIMENT_PATH, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return response.json() as Promise<ExperimentStartResult>;
};

export const fetchExperimentStatus = async (
  runId: string,
): Promise<ExperimentStatus> => {
  const response = await ownerFetch(`${EXPERIMENT_PATH}/${runId}/status`, {
    method: "GET",
  });
  return response.json() as Promise<ExperimentStatus>;
};

/**
 * Live per-paper progress via SSE (specs/experiment_progress_detail/
 * spec.md §5) -- `fetch` + a manual frame parser, not `EventSource`, so
 * a 403 surfaces as NoOwnerError like every other call here. No automatic reconnect the
 * way `EventSource` provides one -- the caller (the component's effect)
 * re-opens the stream on error/early close while the run is still going.
 */
export async function* streamExperimentEvents(
  runId: string,
  signal?: AbortSignal,
): AsyncGenerator<StreamEvent> {
  const response = await apiFetch(`${API_BASE_URL}${EXPERIMENT_PATH}/${runId}/stream`, {
    signal,
  });
  if (response.status === 401 || response.status === 403) {
    throw new NoOwnerError(await errorDetail(response));
  }
  if (!response.ok || !response.body) {
    throw new Error(`Could not open live progress stream (status ${response.status}).`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      buffer += decoder.decode(value, { stream: true });

      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const record = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        for (const line of record.split("\n")) {
          if (!line.startsWith("data:")) continue; // skips ": keepalive" comments
          const payload = line.slice("data:".length).trim();
          if (payload) yield JSON.parse(payload) as StreamEvent;
        }
        boundary = buffer.indexOf("\n\n");
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export type ManifestTool = {
  name: string;
  description: string;
  state_key: string | null;
  prompt: string;
};

export type ManifestPreview = {
  manifest: string;
  // null when served from the local fallback rather than a Langfuse version.
  version: number | null;
  tools: ManifestTool[];
};

/** The owner's `latest` manifest -- what the next run will use. A manifest
 * the run would reject comes back as an Error carrying the backend's reason. */
export const fetchManifestPreview = async (): Promise<ManifestPreview> => {
  const response = await ownerFetch(MANIFEST_PATH, { method: "GET" });
  return response.json() as Promise<ManifestPreview>;
};

export const fetchDatasetItems = async (): Promise<string[]> => {
  const response = await ownerFetch(DATASET_ITEMS_PATH, { method: "GET" });
  const body = (await response.json()) as { paper_ids: string[] };
  return body.paper_ids;
};

/** Owner-scoped experiments list -- shaped identically to
 * fetchGoldScoringExperiments (same GoldScoringExperimentSummary type) so
 * the same ExperimentPicker component works with either fetcher. */
export const fetchOwnerExperiments = async (
  query?: string,
): Promise<GoldScoringExperimentSummary[]> => {
  const url = apiUrl(`${API_BASE_URL}${EXPERIMENTS_LIST_PATH}`);
  if (query?.trim()) url.searchParams.set("q", query.trim());

  const response = await ownerFetch(url.pathname + url.search, { method: "GET" });
  return response.json() as Promise<GoldScoringExperimentSummary[]>;
};
