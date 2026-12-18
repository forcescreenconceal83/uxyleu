// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { DecisionError } from "../journal";
import {
  checksState,
  confirmCheckEntry,
  confirmChecksEntry,
  fingerprint,
  reopenChecksEntry,
  resetChecksEntry,
  revertCheckEntry,
  sendBackEntry,
  undoChecksEntry,
} from "./decisions";
import type { Check } from "./types";

const at = (s: number) => new Date(Date.UTC(2026, 9, 27, 10, 0, s));
const mk = (id: string, status: Check["status"], valueM = 1): Check => ({ id, area: "balance", title: id, status, explanation: "…", figures: [{ label: "x", valueM }], sources: [{ kind: "step", label: "Step 4", step: "4" }], fix: { text: "…", step: "4" } });

describe("step-7 decisions (journal tool 7-checks)", () => {
  const checks = [mk("a", "pass"), mk("w", "warn"), mk("f", "fail")];

  it("code's result first: warnings and failures are open; a failure blocks Confirm checks", () => {
    const st = checksState([], checks);
    expect(st.rows.map((r) => r.open)).toEqual([false, true, true]);
    expect(st.openFails.map((r) => r.check.id)).toEqual(["f"]);
    expect(() => confirmChecksEntry([], checks)).toThrow(DecisionError);
  });

  it("confirming needs a reason, is journaled as 7-checks, and closes the check", () => {
    expect(() => confirmCheckEntry([], checks[2], { reason: " " })).toThrow("Say why this is acceptable");
    expect(() => confirmCheckEntry([], checks[0], { reason: "x" })).toThrow("passes");
    const e = confirmCheckEntry([], checks[2], { reason: "Rounding in the 10-K", now: at(0) });
    expect(e).toMatchObject({ tool: "7-checks", decision: "confirm_check", reason: "Rounding in the 10-K", check: { id: "f", status: "fail", fingerprint: fingerprint(checks[2]) } });
    const st = checksState([e], checks);
    expect(st.openFails).toEqual([]);
    const c = confirmChecksEntry([e], checks, { now: at(1) });
    expect(c.snapshot).toMatchObject({ checks: 3, pass: 1, warn: 1, fail: 1, openWarnings: 1 });
    expect(checksState([e, c], checks).confirmed).toBe(true);
  });

  it("a check that changes after it was confirmed is open again; so is the step's confirmation", () => {
    const e = confirmCheckEntry([], checks[2], { reason: "ok", now: at(0) });
    const c = confirmChecksEntry([e], checks, { now: at(1) });
    const changed = [checks[0], checks[1], mk("f", "fail", 2)];
    const st = checksState([e, c], changed);
    expect(st.rows[2]).toMatchObject({ stale: true, open: true });
    expect(st).toMatchObject({ confirmed: false, confirmationStale: true });
  });

  it("sent back to a step: needs a reason, stays open until the check passes", () => {
    expect(() => sendBackEntry([], checks[2], "4", { reason: "" })).toThrow("step 4");
    const e = sendBackEntry([], checks[2], "4", { reason: "Classify the remainder", now: at(0) });
    expect(checksState([e], checks).rows[2]).toMatchObject({ decision: "sent_back", sentTo: "4", open: true });
    const fixed = [checks[0], checks[1], mk("f", "pass")];
    expect(checksState([e], fixed).rows[2]).toMatchObject({ decision: "sent_back", open: false });
  });

  it("revert, undo (10 s), reset and change decision are new entries", () => {
    const e = confirmCheckEntry([], checks[1], { reason: "Real growth", now: at(0) });
    const rv = revertCheckEntry([e], checks[1], { reason: "Look again", now: at(20) });
    expect(checksState([e, rv], checks).rows[1]).toMatchObject({ decision: "none", open: true });
    expect(() => revertCheckEntry([], checks[1], { reason: "x" })).toThrow("no decision");

    const u = undoChecksEntry([e], checks, at(5))!;
    expect(u).toMatchObject({ decision: "undo", undoes: e.id });
    expect(checksState([e, u], checks).rows[1].decision).toBe("none");
    expect(undoChecksEntry([e], checks, at(30))).toBeNull();

    const f = confirmCheckEntry([], checks[2], { reason: "ok", now: at(0) });
    const c = confirmChecksEntry([f], checks, { now: at(1) });
    expect(() => confirmChecksEntry([f, c], checks)).toThrow("already confirmed");
    const ro = reopenChecksEntry([f, c], checks, "New figures", at(2));
    expect(checksState([f, c, ro], checks).confirmed).toBe(false);
    expect(() => reopenChecksEntry([], checks, "x")).toThrow("not confirmed");

    const rs = resetChecksEntry([f, c], checks, { reason: "Start over", now: at(3) });
    const st = checksState([f, c, rs], checks);
    expect(st.confirmed).toBe(false);
    expect(st.rows.every((r) => r.decision === "none")).toBe(true);
    expect(() => resetChecksEntry([], checks, { reason: "x" })).toThrow("Nothing to reset");
    // The history keeps every entry.
    expect(st.history.map((h) => h.entry.decision)).toEqual(["confirm_check", "confirm_step", "reset_step"]);
  });
});
