import { describe, expect, it } from "vitest";
import { WheelLock, applyMove, keyToMove, parseHash } from "./deck";

const free = { inEditable: false, onControl: false };

describe("keyToMove", () => {
  it("maps next / previous / first / last keys", () => {
    for (const k of ["ArrowDown", "ArrowRight", "PageDown", " ", "Enter"]) {
      expect(keyToMove(k, free)).toEqual({ type: "step", delta: 1 });
    }
    for (const k of ["ArrowUp", "ArrowLeft", "PageUp"]) {
      expect(keyToMove(k, free)).toEqual({ type: "step", delta: -1 });
    }
    expect(keyToMove("Home", free)).toEqual({ type: "first" });
    expect(keyToMove("End", free)).toEqual({ type: "last" });
    expect(keyToMove("a", free)).toBeNull();
  });
  it("ignores every key while typing", () => {
    expect(keyToMove("ArrowDown", { inEditable: true, onControl: false })).toBeNull();
  });
  it("leaves Space and Enter to a focused button or link", () => {
    const onButton = { inEditable: false, onControl: true };
    expect(keyToMove("Enter", onButton)).toBeNull();
    expect(keyToMove(" ", onButton)).toBeNull();
    expect(keyToMove("ArrowDown", onButton)).toEqual({ type: "step", delta: 1 });
  });
});

describe("applyMove", () => {
  it("clamps to the deck", () => {
    expect(applyMove(0, { type: "step", delta: -1 }, 6)).toBe(0);
    expect(applyMove(5, { type: "step", delta: 1 }, 6)).toBe(5);
    expect(applyMove(2, { type: "last" }, 6)).toBe(5);
    expect(applyMove(4, { type: "first" }, 6)).toBe(0);
  });
});

describe("parseHash", () => {
  it("reads #1..#n", () => {
    expect(parseHash("#1", 6)).toBe(0);
    expect(parseHash("#6", 6)).toBe(5);
    expect(parseHash("#7", 6)).toBeNull();
    expect(parseHash("", 6)).toBeNull();
    expect(parseHash("#x", 6)).toBeNull();
  });
});

describe("WheelLock", () => {
  it("turns one gesture with inertia into exactly one move", () => {
    const lock = new WheelLock(250);
    const moves: number[] = [];
    // 60 events, 16 ms apart, decaying like trackpad inertia.
    for (let i = 0; i < 60; i++) moves.push(lock.accept(80 * 0.93 ** i, i * 16));
    expect(moves.filter((m) => m !== 0)).toEqual([1]);
  });
  it("accepts a new gesture after a quiet gap", () => {
    const lock = new WheelLock(250);
    expect(lock.accept(40, 0)).toBe(1);
    expect(lock.accept(40, 100)).toBe(0);
    expect(lock.accept(-40, 400)).toBe(-1);
  });
  it("ignores tiny deltas", () => {
    expect(new WheelLock().accept(1, 0)).toBe(0);
  });
});
