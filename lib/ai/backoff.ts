// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Exponential backoff for free-tier rate limits. Pure; the desk uses it to
// show "waiting for rate limit" with a countdown.

export const BACKOFF = { baseMs: 2000, maxMs: 60000, attempts: 6 } as const;

/**
 * Delay before retry number `attempt` (1-based). A server-given delay wins
 * (plus a small margin); otherwise base · 2^(attempt-1) with ±20 % jitter.
 */
export function backoffDelay(attempt: number, retryAfterMs: number | null, random = Math.random): number {
  if (retryAfterMs !== null && retryAfterMs > 0) return Math.min(BACKOFF.maxMs, retryAfterMs + 500);
  const exp = BACKOFF.baseMs * 2 ** (attempt - 1);
  const jitter = 0.8 + random() * 0.4;
  return Math.min(BACKOFF.maxMs, Math.round(exp * jitter));
}
