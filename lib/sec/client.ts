import "server-only";

// Server-side EDGAR client: identifies us with SEC_USER_AGENT and stays under
// SEC fair-access limits (≤ 10 requests/second). Every request has a time limit
// (SEC_FETCH_TIMEOUT_MS, default 60 s): a slow EDGAR page ends in an error the
// caller can report, never in a request that hangs.

export class SecConfigError extends Error {}

/** What went wrong upstream: no answer in time, a network failure, or an HTTP error status. */
export type SecErrorKind = "timeout" | "network" | "http";

export class SecUpstreamError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly kind: SecErrorKind = status ? "http" : "network",
  ) {
    super(message);
  }
}

export interface SecFetchOptions {
  /** Time limit for this request, headers and body (default: SEC_FETCH_TIMEOUT_MS, else 60 s). */
  timeoutMs?: number;
  /** The caller's own signal (e.g. a request budget). */
  signal?: AbortSignal;
}

const MIN_INTERVAL_MS = 110; // ~9 req/s, a little under the SEC limit
const DEFAULT_TIMEOUT_MS = 60_000;
let nextSlot = 0;

async function throttle() {
  const now = Date.now();
  const wait = Math.max(0, nextSlot - now);
  nextSlot = Math.max(now, nextSlot) + MIN_INTERVAL_MS;
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
}

function userAgent(): string {
  const ua = process.env.SEC_USER_AGENT?.trim();
  if (!ua) {
    throw new SecConfigError(
      "SEC_USER_AGENT is not set. Copy .env.local.example to .env.local and add a contact email.",
    );
  }
  return ua;
}

/** The per-request time limit in force (SEC_FETCH_TIMEOUT_MS when it is a positive number). */
export function secTimeoutMs(): number {
  const v = Number(process.env.SEC_FETCH_TIMEOUT_MS);
  return Number.isFinite(v) && v > 0 ? v : DEFAULT_TIMEOUT_MS;
}

async function secFetch<T>(url: string, accept: string, read: (res: Response) => Promise<T>, opts: SecFetchOptions): Promise<T> {
  const ua = userAgent();
  await throttle();
  const timeoutMs = opts.timeoutMs ?? secTimeoutMs();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new SecUpstreamError(`SEC did not answer within ${Math.round(timeoutMs / 1000)} s for ${url}`, undefined, "timeout")), timeoutMs);
  const onCaller = () => ctrl.abort(opts.signal?.reason);
  if (opts.signal?.aborted) onCaller();
  else opts.signal?.addEventListener("abort", onCaller, { once: true });
  const fail = (err: unknown): never => {
    const reason = ctrl.signal.reason;
    if (ctrl.signal.aborted && reason instanceof Error) throw reason;
    if (err instanceof SecUpstreamError) throw err;
    throw new SecUpstreamError(`Network error calling SEC: ${(err as Error).message}`);
  };
  try {
    if (ctrl.signal.aborted) return fail(new Error("aborted before the request was sent"));
    let res: Response;
    try {
      res = await fetch(url, { headers: { "User-Agent": ua, "Accept-Encoding": "gzip, deflate", Accept: accept }, signal: ctrl.signal });
    } catch (err) {
      return fail(err);
    }
    if (!res.ok) throw new SecUpstreamError(`SEC responded ${res.status} for ${url}`, res.status);
    try {
      return await read(res);
    } catch (err) {
      return fail(err);
    }
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onCaller);
  }
}

export function secFetchJson<T>(url: string, opts: SecFetchOptions = {}): Promise<T> {
  return secFetch(url, "application/json", (res) => res.json() as Promise<T>, opts);
}

/** Same rules as secFetchJson, for filing documents (HTML). */
export function secFetchText(url: string, opts: SecFetchOptions = {}): Promise<string> {
  return secFetch(url, "text/html", (res) => res.text(), opts);
}
