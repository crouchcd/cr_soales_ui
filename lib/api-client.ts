// An empty NEXT_PUBLIC_API_BASE_URL means the API shares this site's origin
// (Cloudflare Access serves both under one hostname, routing /api/v1 to the API).
export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000"
).replace(/\/+$/g, "");

/** `new URL` that also accepts the relative `/api/v1/...` URLs of a same-origin API. */
export const apiUrl = (url: string): URL =>
  new URL(
    url,
    typeof window === "undefined" ? "http://localhost" : window.location.origin,
  );

const RELOAD_GUARD_KEY = "soales:access-reload-at";

/**
 * `fetch` for API calls. When the Cloudflare Access login expires, Access
 * answers with a redirect to its login page, which `fetch` can't follow
 * across origins. Reloading the page lets Access show the login instead.
 */
export const apiFetch = async (
  input: string | URL,
  init?: RequestInit,
): Promise<Response> => {
  const response = await fetch(input, { ...init, redirect: "manual" });
  if (response.type === "opaqueredirect" && typeof window !== "undefined") {
    // Guard against a reload loop if something else ever redirects.
    const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) ?? 0);
    if (Date.now() - last > 30_000) {
      sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
      window.location.reload();
    }
    throw new Error("Your login has expired. Reload the page to sign in again.");
  }
  return response;
};

/** A short, readable reason for a failed API response. */
export const errorDetail = async (response: Response): Promise<string> => {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const body = await response.json();
    return typeof body.detail === "string" ? body.detail : JSON.stringify(body);
  }
  // Non-JSON bodies are usually an HTML error page; don't show the markup.
  const hint = response.status >= 500 ? " Try again in a minute." : "";
  return `Request failed (HTTP ${response.status}).${hint}`;
};
