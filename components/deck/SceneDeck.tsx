"use client";

import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { WheelLock, applyMove, keyToMove, parseHash, type DeckMove } from "@/lib/deck";

export interface Scene {
  title: string;
  tone: "ink" | "paper";
  node: React.ReactNode;
}

interface DeckState {
  index: number;
  /** Outgoing scene while a transition runs. */
  prev: number | null;
  dir: 1 | -1;
  /** Bumped on every move; stale transition callbacks compare against it. */
  seq: number;
  /** Per-scene visit count, used as React key so a scene remounts (and replays) on every visit. */
  visits: number[];
  /** True once the user has navigated (we never steal focus on first load). */
  moved: boolean;
}

const EASE = "cubic-bezier(.4,0,.2,1)";
const PAPER_MS = 700;
const INK_MS = 1000;
const SWIPE_PX = 40;

const pad = (n: number) => String(n).padStart(2, "0");

export function SceneDeck({ scenes, header }: { scenes: Scene[]; header: React.ReactNode }) {
  const count = scenes.length;
  const reduced = useReducedMotion();
  const [state, setState] = useState<DeckState>(() => ({
    index: 0,
    prev: null,
    dir: 1,
    seq: 0,
    visits: scenes.map(() => 0),
    moved: false,
  }));
  const indexRef = useRef(0);
  const running = useRef<Animation[]>([]);
  const slides = useRef(new Map<number, HTMLDivElement>());
  const deckRef = useRef<HTMLDivElement>(null);
  const lastSeq = useRef(0);

  const go = useCallback(
    (target: number, { instant = false } = {}) => {
      const from = indexRef.current;
      if (target === from) return;
      // A new input finishes the running transition at once, then starts the next.
      for (const a of running.current) {
        a.finish();
        a.cancel();
      }
      running.current = [];
      indexRef.current = target;
      history.replaceState(null, "", `#${target + 1}`);
      setState((s) => {
        const visits = [...s.visits];
        visits[target] += 1;
        return {
          index: target,
          prev: instant || reduced ? null : from,
          dir: target > from ? 1 : -1,
          seq: s.seq + 1,
          visits,
          moved: s.moved || !instant,
        };
      });
    },
    [reduced],
  );

  const move = useCallback((m: DeckMove) => go(applyMove(indexRef.current, m, count)), [go, count]);

  // Run the transition for the scenes just mounted.
  useLayoutEffect(() => {
    const { index, prev, dir, seq } = state;
    if (seq === lastSeq.current) return;
    lastSeq.current = seq;
    const incoming = slides.current.get(index);
    if (state.moved) {
      incoming?.querySelector<HTMLElement>("[data-scene-heading]")?.focus({ preventScroll: true });
    }
    if (prev === null || !incoming) return;
    const outgoing = slides.current.get(prev);
    const ink = scenes[index].tone === "ink";
    const total = ink ? INK_MS : PAPER_MS;
    const anims: Animation[] = [];
    if (outgoing) {
      anims.push(
        outgoing.animate(
          [
            { opacity: 1, transform: "translateY(0)" },
            { opacity: 0, transform: `translateY(${-1.5 * dir}%)` },
          ],
          // Ink scenes: the old scene clears first, so the cut passes through ink.
          { duration: ink ? total * 0.5 : total, easing: EASE, fill: "forwards" },
        ),
      );
    }
    anims.push(
      incoming.animate(
        [
          { opacity: 0, transform: `translateY(${2.5 * dir}%)` },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: ink ? total * 0.6 : total, delay: ink ? total * 0.4 : 0, easing: EASE, fill: "backwards" },
      ),
    );
    running.current = anims;
    Promise.all(anims.map((a) => a.finished))
      .catch(() => undefined)
      .then(() => {
        setState((s) => (s.seq === seq ? { ...s, prev: null } : s));
      });
  }, [state, scenes]);

  // Deep link on load (instant), then manual hash edits (animated).
  useEffect(() => {
    const target = parseHash(location.hash, count);
    if (target !== null) go(target, { instant: true });
    const onHash = () => {
      const t = parseHash(location.hash, count);
      if (t !== null) go(t);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [go, count]);

  // Keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      const el = e.target instanceof Element ? e.target : null;
      const m = keyToMove(e.key, {
        inEditable: !!el?.closest("input, textarea, select, [contenteditable='true']"),
        onControl: !!el?.closest("button, a, [role='button']"),
      });
      if (!m) return;
      e.preventDefault();
      move(m);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move]);

  // Wheel / trackpad and touch: one gesture = one scene.
  useEffect(() => {
    const deck = deckRef.current;
    if (!deck) return;
    const lock = new WheelLock(250);
    let start: { x: number; y: number } | null = null;

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return; // pinch-zoom
      e.preventDefault();
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      const step = lock.accept(delta, e.timeStamp);
      if (step) move({ type: "step", delta: step });
    };
    const onTouchStart = (e: TouchEvent) => {
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    // Block one-finger page bounce; leave pinch-zoom alone.
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 1) e.preventDefault();
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (!start) return;
      const t = e.changedTouches[0];
      const dx = start.x - t.clientX;
      const dy = start.y - t.clientY;
      start = null;
      const d = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
      if (Math.abs(d) > SWIPE_PX) move({ type: "step", delta: d > 0 ? 1 : -1 });
    };

    deck.addEventListener("wheel", onWheel, { passive: false });
    deck.addEventListener("touchstart", onTouchStart, { passive: true });
    deck.addEventListener("touchmove", onTouchMove, { passive: false });
    deck.addEventListener("touchend", onTouchEnd);
    return () => {
      deck.removeEventListener("wheel", onWheel);
      deck.removeEventListener("touchstart", onTouchStart);
      deck.removeEventListener("touchmove", onTouchMove);
      deck.removeEventListener("touchend", onTouchEnd);
    };
  }, [move]);

  const { index, prev, visits } = state;
  const tone = scenes[index].tone;
  const onInk = tone === "ink";

  return (
    <div
      ref={deckRef}
      className="fixed inset-0 h-dvh overflow-hidden overscroll-none"
      style={{ background: onInk ? "var(--color-night)" : "var(--color-canvas)" }}
    >
      {scenes.map((scene, i) =>
        i === index || i === prev ? (
          <div
            key={`${i}-${visits[i]}`}
            ref={(el) => {
              if (el) slides.current.set(i, el);
            }}
            className={`absolute inset-0 ${scene.tone === "ink" ? "section-ink" : "section-light"}`}
            inert={i !== index}
            aria-hidden={i !== index}
            role="group"
            aria-roledescription="scene"
            aria-label={`${i + 1} of ${count}: ${scene.title}`}
          >
            {scene.node}
          </div>
        ) : null,
      )}

      {/* Chrome */}
      <div className={`pointer-events-none absolute inset-x-0 top-0 z-30 ${onInk ? "text-white" : "text-ink"}`}>
        <div className="h-0.5 bg-human transition-[width] duration-700" style={{ width: `${((index + 1) / count) * 100}%` }} />
        <div className="pointer-events-auto">{header}</div>
      </div>

      <nav
        aria-label="Scenes"
        className="absolute top-1/2 right-4 z-30 hidden -translate-y-1/2 flex-col gap-3 sm:flex lg:right-6"
      >
        {scenes.map((scene, i) => (
          <button
            key={scene.title}
            type="button"
            onClick={() => go(i)}
            aria-label={`Scene ${i + 1}: ${scene.title}`}
            aria-current={i === index ? "step" : undefined}
            className="group flex size-5 items-center justify-center"
          >
            <span
              className={`block rounded-full transition-all duration-500 ${
                i === index
                  ? "size-2.5 bg-human"
                  : `size-1.5 ${onInk ? "bg-canvas/30 group-hover:bg-canvas/70" : "bg-ink/25 group-hover:bg-ink/60"}`
              }`}
            />
          </button>
        ))}
      </nav>

      <p
        aria-hidden="true"
        className={`num absolute right-5 bottom-4 z-30 text-xs lg:right-7 ${onInk ? "text-night-mute" : "text-muted"}`}
      >
        <span className={onInk ? "text-white" : "text-ink"}>{pad(index + 1)}</span> / {pad(count)}
      </p>

      {index === 0 && (
        <p className="num absolute bottom-4 left-1/2 z-30 -translate-x-1/2 text-xs text-night-mute">
          <span className="[@media(pointer:coarse)]:hidden">↑ ↓ to navigate</span>
          <span className="hidden [@media(pointer:coarse)]:inline">Swipe up</span>
        </p>
      )}

      <p aria-live="polite" className="sr-only">
        {state.moved ? `Scene ${index + 1} of ${count}: ${scenes[index].title}` : ""}
      </p>
    </div>
  );
}
