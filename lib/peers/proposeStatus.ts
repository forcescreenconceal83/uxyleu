// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// What step 6 says while the peers are proposed and when the proposal fails (usePeers, PeersView).
// The browser gives up after PROPOSE_CLIENT_TIMEOUT_MS, after the server's own limits (the route
// starts no SEC read after 240 s; maxDuration is 300 s) would have answered, so the step never
// stays on "Proposing peers". Pure, unit-tested.

export const PROPOSE_CLIENT_TIMEOUT_MS = 290_000;

const BASE = "Proposing peers from EDGAR (company lists by SIC code, revenue frames, submissions)…";

/** The waiting line, with the time elapsed once it is long enough to notice. */
export function proposeWaitText(elapsedS: number): string {
  if (elapsedS < 10) return BASE;
  return `${BASE} ${elapsedS} s. EDGAR can be slow; the step gives up after ${Math.round(PROPOSE_CLIENT_TIMEOUT_MS / 1000)} s and says why.`;
}

/** The error shown for a failed proposal call: the server's message, else one written from the HTTP status. */
export function proposeErrorText(status: number, body: { error?: unknown } | null): string {
  if (body && typeof body.error === "string" && body.error) return body.error;
  if (status === 504) return "The server did not finish the peer proposal in time (EDGAR is answering slowly). Retry, or add peers with the search below.";
  if (status === 403 || status === 429) return `SEC EDGAR refused or rate-limited the requests (HTTP ${status}). Retry in a few minutes, or add peers with the search below.`;
  return `Peer proposal failed (HTTP ${status}). Retry, or add peers with the search below.`;
}

export const CLIENT_TIMEOUT_TEXT = `No answer from the server after ${Math.round(PROPOSE_CLIENT_TIMEOUT_MS / 1000)} s: the peer proposal was stopped. Retry, or add peers with the search below.`;

export const NO_REVENUE_TEXT = "The run's revenue is not available from step 4: peers cannot be ranked by size. Add peers with the search below.";
