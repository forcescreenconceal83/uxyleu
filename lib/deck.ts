// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Pure navigation logic for the full-screen landing deck (unit-tested).

export type DeckMove = { type: "step"; delta: 1 | -1 } | { type: "first" } | { type: "last" };

export interface KeyContext {
  /** Focus is in an input, textarea, select or contenteditable. */
  inEditable: boolean;
  /** Focus is on a button or link, which owns Space and Enter. */
  onControl: boolean;
}

export function keyToMove(key: string, ctx: KeyContext): DeckMove | null {
  if (ctx.inEditable) return null;
  switch (key) {
    case "ArrowDown":
    case "ArrowRight":
    case "PageDown":
      return { type: "step", delta: 1 };
    case " ":
    case "Enter":
      return ctx.onControl ? null : { type: "step", delta: 1 };
    case "ArrowUp":
    case "ArrowLeft":
    case "PageUp":
      return { type: "step", delta: -1 };
    case "Home":
      return { type: "first" };
    case "End":
      return { type: "last" };
    default:
      return null;
  }
}

export function applyMove(index: number, move: DeckMove, count: number): number {
  const target = move.type === "first" ? 0 : move.type === "last" ? count - 1 : index + move.delta;
  return Math.min(count - 1, Math.max(0, target));
}

/** "#3" → 2 (zero-based); null when absent or out of range. */
export function parseHash(hash: string, count: number): number | null {
  const m = /^#(\d+)$/.exec(hash);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= count ? n - 1 : null;
}

/**
 * One wheel / trackpad gesture = one scene. The first event past the threshold
 * moves and locks; every later event (inertia included) pushes the unlock time
 * back, so the lock only opens after `quietMs` without wheel events.
 */
export class WheelLock {
  private lockedUntil = -Infinity;

  constructor(
    private readonly quietMs = 250,
    private readonly threshold = 4,
  ) {}

  accept(deltaY: number, now: number): 1 | -1 | 0 {
    const locked = now < this.lockedUntil;
    const significant = Math.abs(deltaY) >= this.threshold;
    if (locked || significant) this.lockedUntil = now + this.quietMs;
    if (locked || !significant) return 0;
    return deltaY > 0 ? 1 : -1;
  }
}
