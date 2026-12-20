"use client";

import { useEffect, useState } from "react";

import GoldScoringReportView, { ExperimentPicker } from "@/components/gold-scoring-report";
import {
  fetchDatasetItems,
  fetchExperimentStatus,
  fetchManifestPreview,
  fetchOwner,
  fetchOwnerExperiments,
  NoOwnerError,
  startPromptExperiment,
  streamExperimentEvents,
  type ExperimentStatus,
  type ManifestPreview,
  type PaperStatus,
} from "@/lib/prompt-experiment-api";

const RUN_ID_STORAGE_KEY = "soales.promptExperiment.runId";
// specs/experiment_progress_detail/spec.md §5: how long to wait before
// re-opening the live stream after it closes without a terminal event
// (the reconnect-after-restart snapshot-and-close case) or errors.
const STREAM_RETRY_DELAY_MS = 3000;

const PAPER_PHASE_LABEL: Record<string, string> = {
  ocr: "OCR",
  eligibility: "eligibility",
  extracting: "extracting",
  finishing: "finishing",
};

function paperStatusLabel(paper: PaperStatus): string {
  if (paper.status === "pending") return "pending";
  if (paper.status === "succeeded") return "done";
  if (paper.status === "failed") {
    const where = paper.phase ? ` during ${PAPER_PHASE_LABEL[paper.phase] ?? paper.phase}` : "";
    return `failed${where}${paper.error ? ` — ${paper.error}` : ""}`;
  }
  // in_flight
  if (paper.phase === "extracting" && paper.fields_total != null) {
    return `extracting (${paper.fields_done} of ${paper.fields_total})`;
  }
  return paper.phase ? PAPER_PHASE_LABEL[paper.phase] ?? paper.phase : "starting…";
}

/** Live per-paper list (specs/experiment_progress_detail/spec.md FR1-FR3,
 * FR7) -- replaces the old "N of M papers complete" text + bar. Scrolls
 * rather than sprawling for a full 18+ paper run, same pattern as
 * PaperPicker above. */
function PaperStatusList({ paperStatus }: { paperStatus: Record<string, PaperStatus> }) {
  const entries = Object.entries(paperStatus).sort(([a], [b]) => a.localeCompare(b));
  const counts = entries.reduce(
    (acc, [, p]) => {
      acc[p.status] = (acc[p.status] ?? 0) + 1;
      return acc;
    },
    {} as Record<string, number>,
  );

  return (
    <div className="grid gap-2">
      <span className="soales-mono text-xs text-[#9ca3af]">
        {counts.succeeded ?? 0} done · {counts.in_flight ?? 0} in progress ·{" "}
        {counts.pending ?? 0} pending
        {counts.failed ? ` · ${counts.failed} failed` : ""}
      </span>
      <div className="soales-panel grid max-h-72 gap-1 overflow-y-auto p-3">
        {entries.map(([paperId, paper]) => (
          <div
            key={paperId}
            className="flex items-center justify-between gap-3 text-sm"
          >
            <span className="soales-mono truncate text-[#ccc3d8]">{paperId}</span>
            <span
              className={
                paper.status === "failed"
                  ? "text-right text-xs text-[#ffb4ab]"
                  : paper.status === "succeeded"
                    ? "text-right text-xs text-[#93c5fd]"
                    : "text-right text-xs text-[#9ca3af]"
              }
            >
              {paperStatusLabel(paper)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Read-only view of the manifest the next run will resolve, re-fetched on
 * demand so a just-saved Langfuse edit shows up without a page reload. */
function ManifestPreviewPanel({ onNoOwner }: { onNoOwner: (err: NoOwnerError) => void }) {
  const [preview, setPreview] = useState<ManifestPreview | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      setPreview(await fetchManifestPreview());
    } catch (err) {
      if (err instanceof NoOwnerError) {
        onNoOwner(err);
        return;
      }
      setPreview(null);
      setError(err instanceof Error ? err.message : "Could not load your prompt.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <details className="soales-panel p-3" open>
      <summary className="soales-mono flex cursor-pointer items-center gap-3 text-[10px] uppercase text-[#ccc3d8]">
        <span>Prompt preview</span>
        {preview ? (
          <span className="normal-case text-[#9ca3af]">
            {preview.manifest}
            {preview.version != null ? ` · v${preview.version}` : " · local fallback"} ·{" "}
            {preview.tools.length} tools
          </span>
        ) : null}
        <button
          type="button"
          className="ml-auto normal-case text-[#93c5fd] underline-offset-2 hover:underline disabled:text-[#9ca3af]"
          onClick={(event) => {
            event.preventDefault();
            load();
          }}
          disabled={loading}
        >
          {loading ? "Loading…" : "Refresh"}
        </button>
      </summary>
      {error ? (
        <p className="mt-3 rounded bg-[#93000a]/20 px-3 py-2 text-sm text-[#ffdad6]">
          A run with this prompt would fail: {error}
        </p>
      ) : null}
      {preview ? (
        <div className="mt-3 grid max-h-96 gap-2 overflow-y-auto">
          {preview.tools.map((tool) => (
            <details key={tool.name} className="rounded border border-[#1f2937] px-3 py-2">
              <summary className="cursor-pointer text-sm">
                <span className="soales-mono text-[#dae2fd]">{tool.name}</span>
                <span className="ml-2 text-xs text-[#9ca3af]">{tool.description}</span>
              </summary>
              <pre className="soales-mono mt-2 whitespace-pre-wrap break-words text-xs text-[#ccc3d8]">
                {tool.prompt}
              </pre>
            </details>
          ))}
        </div>
      ) : null}
    </details>
  );
}

/** Shown when the caller's login has no experiment owner (or the owner
 * lookup failed). Owners are mapped from login emails by an admin. */
function NoOwnerNotice({ message }: { message: string }) {
  return (
    <div className="soales-panel grid max-w-xl gap-2 p-4 text-sm text-[#ccc3d8]">
      <p className="text-[#ffb4ab]">{message}</p>
      <p>Reports still work. To run experiments, ask Cameron to add your login email as an owner.</p>
    </div>
  );
}

/** All-checked-by-default checkbox picker over the gold-standard papers
 * (spec §4, FR2). IDs only -- no titles, see spec §6. */
function PaperPicker({
  paperIds,
  selected,
  onChange,
  disabled,
}: {
  paperIds: string[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  disabled: boolean;
}) {
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };

  const allChecked = selected.size === paperIds.length;

  return (
    <div className="soales-panel grid max-h-72 gap-1 overflow-y-auto p-3">
      <label className="mb-1 flex items-center gap-2 border-b border-[#1f2937] pb-2 text-sm font-medium text-[#dae2fd]">
        <input
          type="checkbox"
          checked={allChecked}
          onChange={(event) => onChange(event.target.checked ? new Set(paperIds) : new Set())}
          className="h-3.5 w-3.5 accent-[#93c5fd]"
          disabled={disabled}
        />
        All papers ({paperIds.length})
      </label>
      {paperIds.map((id) => (
        <label key={id} className="soales-mono flex items-center gap-2 text-sm text-[#ccc3d8]">
          <input
            type="checkbox"
            checked={selected.has(id)}
            onChange={() => toggle(id)}
            className="h-3.5 w-3.5 accent-[#93c5fd]"
            disabled={disabled}
          />
          {id}
        </label>
      ))}
    </div>
  );
}

export default function PromptExperimentRunner() {
  const [owner, setOwner] = useState<string | null>(null);
  const [ownerError, setOwnerError] = useState("");
  const [paperIds, setPaperIds] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [runName, setRunName] = useState("");
  const [runId, setRunId] = useState<string | null>(null);
  const [status, setStatus] = useState<ExperimentStatus | null>(null);
  const [error, setError] = useState("");
  const [starting, setStarting] = useState(false);
  // Cloned from the gold-scoring report UI's own picker, scoped to the
  // caller's owner (specs/prompt_experiment_ui/spec.md) -- browsing a past
  // experiment is independent of the current run/idle state below it.
  const [pickerValue, setPickerValue] = useState("");
  const [viewedExperimentId, setViewedExperimentId] = useState<string | null>(null);

  // Resolve the owner from the login, and reconnect to a persisted run on
  // mount or refresh (FR9) -- sessionStorage only, never the URL (spec §3).
  useEffect(() => {
    fetchOwner()
      .then(setOwner)
      .catch((err) =>
        setOwnerError(err instanceof Error ? err.message : "Could not look up your owner."),
      );
    const storedRunId = window.sessionStorage.getItem(RUN_ID_STORAGE_KEY);
    if (storedRunId) setRunId(storedRunId);
  }, []);

  useEffect(() => {
    if (!owner) return;
    fetchDatasetItems()
      .then((ids) => {
        setPaperIds(ids);
        setSelected(new Set(ids));
      })
      .catch((err) => {
        if (err instanceof NoOwnerError) {
          onNoOwner(err);
          return;
        }
        setError("Could not load the paper list.");
      });
  }, [owner]);

  // One REST snapshot for the initial paint (also covers a refresh or
  // return visit to an already-finished run), then a live SSE stream for
  // updates while the run is still going (specs/experiment_progress_
  // detail/spec.md §5). No automatic reconnect the way EventSource gives
  // for free -- this effect re-opens the stream itself on an error or an
  // early close (e.g. the reconnect-after-restart snapshot-and-close
  // case) while the run still looks like it's running.
  useEffect(() => {
    if (!owner || !runId) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const controller = new AbortController();

    const openStream = async () => {
      if (cancelled) return;
      try {
        for await (const event of streamExperimentEvents(runId, controller.signal)) {
          if (cancelled) return;
          if (event.type === "paper") {
            setStatus((prev) =>
              prev
                ? {
                    ...prev,
                    paper_status: {
                      ...prev.paper_status,
                      [event.paper_id]: {
                        status: event.status,
                        phase: event.phase,
                        fields_done: event.fields_done,
                        fields_total: event.fields_total,
                        error: event.error,
                      },
                    },
                  }
                : prev,
            );
          } else if (event.type === "terminal") {
            setStatus((prev) =>
              prev
                ? {
                    ...prev,
                    status: event.status,
                    error: event.error,
                    langfuse_experiment_id: event.langfuse_experiment_id,
                  }
                : prev,
            );
            return;
          } else {
            setStatus((prev) =>
              prev
                ? {
                    ...prev,
                    status: event.status,
                    error: event.error,
                    paper_status: event.paper_status,
                    langfuse_experiment_id: event.langfuse_experiment_id,
                  }
                : prev,
            );
          }
        }
        // Stream closed without a terminal event -- retry rather than
        // going silent.
        if (!cancelled) retryTimer = setTimeout(openStream, STREAM_RETRY_DELAY_MS);
      } catch (err) {
        if (cancelled) return;
        if (err instanceof NoOwnerError) {
          onNoOwner(err);
          return;
        }
        retryTimer = setTimeout(openStream, STREAM_RETRY_DELAY_MS);
      }
    };

    (async () => {
      try {
        const initial = await fetchExperimentStatus(runId);
        if (cancelled) return;
        setStatus(initial);
        if (initial.status === "running") openStream();
      } catch (err) {
        if (cancelled) return;
        if (err instanceof NoOwnerError) {
          onNoOwner(err);
          return;
        }
        setError(err instanceof Error ? err.message : "Could not fetch run status.");
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [owner, runId]);

  // The owner mapping can change while the page is open; any owner-scoped
  // call that gets a 401/403 drops back to the notice.
  const onNoOwner = (err: NoOwnerError) => {
    window.sessionStorage.removeItem(RUN_ID_STORAGE_KEY);
    setOwner(null);
    setOwnerError(err.message);
    setRunId(null);
    setStatus(null);
    setPaperIds([]);
    setSelected(new Set());
    setError("");
  };

  const onStart = async () => {
    if (!owner) return;
    setError("");
    setStarting(true);
    try {
      const allSelected = selected.size === paperIds.length;
      const result = await startPromptExperiment(
        allSelected ? undefined : Array.from(selected),
        runName,
      );
      window.sessionStorage.setItem(RUN_ID_STORAGE_KEY, result.run_id);
      setRunId(result.run_id);
      setStatus(null);
      setRunName("");
    } catch (err) {
      if (err instanceof NoOwnerError) {
        onNoOwner(err);
        return;
      }
      setError(err instanceof Error ? err.message : "Could not start the run.");
    } finally {
      setStarting(false);
    }
  };

  // Named for what it does (forget the tracked run), not when it's used --
  // this is the one escape hatch out of "running"/stuck/succeeded/failed,
  // so every caller below reuses it rather than each inventing its own
  // reset. Doesn't touch the owner.
  const onClearRun = () => {
    window.sessionStorage.removeItem(RUN_ID_STORAGE_KEY);
    setRunId(null);
    setStatus(null);
    setError("");
  };

  if (ownerError) return <NoOwnerNotice message={ownerError} />;
  if (!owner) return <p className="text-sm text-[#9ca3af]">Checking your login…</p>;

  const fetchOwnExperiments = (q?: string) => fetchOwnerExperiments(q);
  // A shown report brings its own picker; don't stack a second one above it.
  const showingReport =
    Boolean(viewedExperimentId) ||
    (status?.status === "succeeded" && Boolean(status.langfuse_experiment_id));

  let body: React.ReactNode;

  if (viewedExperimentId) {
    body = (
      <>
        <button
          type="button"
          className="soales-mono w-fit text-xs text-[#93c5fd] underline-offset-2 hover:underline"
          onClick={() => setViewedExperimentId(null)}
        >
          ← Back
        </button>
        <GoldScoringReportView
          initialExperimentId={viewedExperimentId}
          fetchOptions={fetchOwnExperiments}
        />
      </>
    );
  } else if (status?.status === "succeeded") {
    body = (
      <>
        <button type="button" className="soales-button-primary w-fit" onClick={onClearRun}>
          Run a new experiment
        </button>
        {status.langfuse_experiment_id ? (
          <GoldScoringReportView
            initialExperimentId={status.langfuse_experiment_id}
            fetchOptions={fetchOwnExperiments}
          />
        ) : (
          <p className="text-sm text-[#ffb4ab]">
            Run finished, but no Langfuse experiment id was recorded -- check &ldquo;Your past
            experiments&rdquo; above once it appears there.
          </p>
        )}
      </>
    );
  } else if (runId && status?.status !== "failed") {
    body = (
      <>
        <div className="soales-panel flex flex-wrap items-center gap-3 p-4">
          <span className="soales-loading-spinner" aria-hidden="true" />
          <span className="text-sm text-[#ccc3d8]">{status ? "Running…" : "Starting…"}</span>
          {status?.run_name ? (
            <span className="soales-mono truncate text-xs text-[#9ca3af]">{status.run_name}</span>
          ) : null}
          <button
            type="button"
            className="soales-mono ml-auto text-xs text-[#9ca3af] underline-offset-2 hover:text-[#93c5fd] hover:underline"
            onClick={onClearRun}
          >
            Clear
          </button>
        </div>
        {status ? <PaperStatusList paperStatus={status.paper_status} /> : null}
        {error ? (
          <p className="text-sm text-[#ffb4ab]">
            {error} Tracking a run that no longer exists? Use &ldquo;Clear&rdquo; above to start fresh.
          </p>
        ) : null}
      </>
    );
  } else if (status?.status === "failed") {
    body = (
      <>
        <p className="rounded bg-[#93000a]/20 px-3 py-2 text-sm text-[#ffdad6]">
          Run failed: {status.error ?? "unknown error"}
        </p>
        <button type="button" className="soales-button-primary w-fit" onClick={onClearRun}>
          Run again
        </button>
      </>
    );
  } else {
    body = (
      <>
        <label className="grid max-w-md gap-1 text-sm">
          <span className="soales-mono text-[10px] uppercase text-[#ccc3d8]">
            Experiment name (optional)
          </span>
          <input
            type="text"
            value={runName}
            onChange={(event) => setRunName(event.target.value)}
            placeholder="e.g. q30-framing-v5 — defaults to a timestamp"
            className="soales-input"
            disabled={starting}
            maxLength={200}
          />
        </label>
        <ManifestPreviewPanel onNoOwner={onNoOwner} />
        <PaperPicker paperIds={paperIds} selected={selected} onChange={setSelected} disabled={starting} />
        {error ? <p className="text-sm text-[#ffb4ab]">{error}</p> : null}
        <button
          type="button"
          className="soales-button-primary w-fit"
          onClick={onStart}
          disabled={starting || paperIds.length === 0 || selected.size === 0}
        >
          {starting ? "Starting…" : "Run experiment"}
        </button>
      </>
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex items-start justify-between gap-3">
        {showingReport ? (
          <div className="flex-1" />
        ) : (
          <div className="soales-panel grid max-w-md flex-1 gap-1 p-3">
            <span className="soales-mono text-[10px] uppercase text-[#ccc3d8]">
              Your past experiments
            </span>
            <ExperimentPicker
              value={pickerValue}
              onChange={setPickerValue}
              onPick={setViewedExperimentId}
              disabled={false}
              fetchOptions={fetchOwnExperiments}
            />
          </div>
        )}
        <span className="soales-mono mt-1 shrink-0 text-xs text-[#9ca3af]">
          Running as <span className="text-[#dae2fd]">{owner}</span>
        </span>
      </div>
      {body}
    </div>
  );
}
