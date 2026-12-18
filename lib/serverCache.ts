// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// Server cache that stores successes only. Failures (EDGAR outage, rate
// limits, timeouts) are thrown with their own type and never cached, so the
// routes can answer with a precise error. (Next's "use cache" is not used for
// these loaders: in production it replaces thrown errors with a generic
// Server Components error, which turned an EDGAR outage into a plain 500.)
//
// Memory first, then a JSON file under data/cache/<namespace> (gitignored)
// when the filesystem is writable, so a local restart doesn't refetch; on a
// read-only host the file layer silently does nothing.

const MAX_ENTRIES = 300;
const memory = new Map<string, { value: unknown; expires: number | null }>();
const inflight = new Map<string, Promise<unknown>>();

// The hint keeps Next's file tracer from following process.cwd() into the whole project.
const root = () => process.env.SERVER_CACHE_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "cache");

/** FNV-1a 32-bit hex, for file names. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const fileFor = (namespace: string, key: string) => path.join(root(), namespace, `${hash(key)}-${key.length}.json`);

function remember(id: string, value: unknown, expires: number | null) {
  memory.delete(id);
  memory.set(id, { value, expires });
  if (memory.size > MAX_ENTRIES) memory.delete(memory.keys().next().value!);
}

export async function getCached<T>(namespace: string, key: string): Promise<T | null> {
  const id = `${namespace}|${key}`;
  const hit = memory.get(id);
  if (hit && (hit.expires === null || hit.expires > Date.now())) return hit.value as T;
  try {
    const stored = JSON.parse(await readFile(fileFor(namespace, key), "utf8")) as { key: string; value: T; expires: number | null };
    if (stored.key !== key || (stored.expires !== null && stored.expires <= Date.now())) return null;
    remember(id, stored.value, stored.expires);
    return stored.value;
  } catch {
    return null;
  }
}

/** The value stored on disk even when it has expired (a last resort when the source does not answer), with its expiry. */
export async function getCachedStale<T>(namespace: string, key: string): Promise<{ value: T; expires: number | null } | null> {
  try {
    const stored = JSON.parse(await readFile(fileFor(namespace, key), "utf8")) as { key: string; value: T; expires: number | null };
    return stored.key === key ? { value: stored.value, expires: stored.expires } : null;
  } catch {
    return null;
  }
}

export async function setCached<T>(namespace: string, key: string, value: T, ttlMs: number | null = null): Promise<void> {
  const expires = ttlMs === null ? null : Date.now() + ttlMs;
  remember(`${namespace}|${key}`, value, expires);
  try {
    await mkdir(path.join(root(), namespace), { recursive: true });
    await writeFile(fileFor(namespace, key), JSON.stringify({ key, value, expires }), "utf8");
  } catch {
    // read-only filesystem (serverless): memory only
  }
}

/**
 * Return the cached value, or run `load` and cache its result. Concurrent
 * callers share one load; a thrown error reaches every caller unchanged.
 */
export async function cached<T>(namespace: string, key: string, ttlMs: number | null, load: () => Promise<T>): Promise<T> {
  const hit = await getCached<T>(namespace, key);
  if (hit !== null) return hit;
  const id = `${namespace}|${key}`;
  const pending = inflight.get(id) as Promise<T> | undefined;
  if (pending) return pending;
  const p = load()
    .then(async (value) => {
      await setCached(namespace, key, value, ttlMs);
      return value;
    })
    .finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

export const DAY_MS = 24 * 60 * 60 * 1000;
