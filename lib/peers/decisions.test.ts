// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { DecisionError } from "../journal";
import { addPeerEntry, confirmPeersEntry, excludePeerEntry, peersConfirmedInJournal, peersState, refOf, reopenPeersEntry, replacePeerEntry, resetPeersEntry, undoPeersEntry, type PeerRef } from "./decisions";
import type { Proposal } from "./propose";

const prop = (cik: number, name: string): Proposal => ({
  cik,
  entityName: name,
  name,
  ticker: name.slice(0, 4).toUpperCase(),
  sic: "3674",
  sicDescription: "Semiconductors & Related Devices",
  match: "sic4",
  revenueM: 1000 + cik,
  revenueEnd: "2014-12-31",
  revenueTag: "Revenues",
  revenueAccession: "x",
  ratio: 1,
  filing: { accession: `0000000${cik}-15-000001`, reportDate: "2014-12-31", filingDate: "2015-02-20", primaryDocument: "a.htm", form: "10-K", url: "" },
  why: [`why ${name}`],
});
const proposed = [prop(11, "Alpha"), prop(12, "Beta"), prop(13, "Solar")];
const bench = [prop(21, "Delta")];
const t0 = new Date("2026-10-27T10:00:00Z");
const later = (s: number) => new Date(t0.getTime() + s * 1000);
const input = (extra: object = {}) => ({ proposed, bench, runCik: 1, now: t0, ...extra });
const ext: PeerRef = { cik: 31, name: "Echo Inc", ticker: "ECHO", sic: "3674", accession: "0000000031-15-000001", doc: "e.htm", reportDate: "2015-01-31", by: "analyst", why: ["by ticker"], proposal: null };

describe("step-6 journal", () => {
  it("the proposal is the list until the analyst decides", () => {
    const st = peersState([], proposed, bench);
    expect(st.peers.map((p) => p.cik)).toEqual([11, 12, 13]);
    expect(st.peers[0]).toMatchObject({ by: "rule", why: ["why Alpha"] });
    expect(st.confirmed).toBe(false);
  });

  it("exclude needs a reason; the peer leaves the list and is kept with the reason", () => {
    const solar = refOf(proposed[2]);
    expect(() => excludePeerEntry([], solar, input())).toThrow(DecisionError);
    const e = excludePeerEntry([], solar, input({ reason: "Solar panels, not chips" }));
    expect(e).toMatchObject({ tool: "6-peers", decision: "remove_peer", itemId: "peer:13", reason: "Solar panels, not chips", peer: { cik: 13, accession: "000000013-15-000001" }, promptVersion: "peers.v1" });
    const st = peersState([e], proposed, bench);
    expect(st.peers.map((p) => p.cik)).toEqual([11, 12]);
    expect(st.excluded).toEqual([{ peer: expect.objectContaining({ cik: 13 }), reason: "Solar panels, not chips", at: e.at }]);
    expect(() => excludePeerEntry([e], solar, input({ reason: "again" }))).toThrow("not in the peer list");
  });

  it("replace keeps the position; add appends; a company is never its own peer or added twice", () => {
    const r = replacePeerEntry([], refOf(proposed[1]), refOf(bench[0]), input({ reason: "Closer business model" }));
    expect(r).toMatchObject({ decision: "replace_peer", itemLabel: "Delta (DELT) replaces Beta (BETA)", peer: { cik: 21, replaces: { cik: 12, name: "Beta" } } });
    const a = addPeerEntry([r], ext, input({ reason: "Same GPU market", now: later(20) }));
    const st = peersState([r, a], proposed, bench);
    expect(st.peers.map((p) => [p.cik, p.by])).toEqual([[11, "rule"], [21, "analyst"], [13, "rule"], [31, "analyst"]]);
    expect(st.peers[1].proposal?.cik).toBe(21); // the bench proposal is kept (revenue, SIC description)
    expect(st.excluded.map((x) => x.peer.cik)).toEqual([12]);
    expect(() => addPeerEntry([r, a], ext, input({ reason: "x" }))).toThrow("already a peer");
    expect(() => addPeerEntry([], { ...ext, cik: 1 }, input({ reason: "x" }))).toThrow("not its own peer");
  });

  it("bring back an excluded peer: an add, the exclusion is lifted", () => {
    const e = excludePeerEntry([], refOf(proposed[2]), input({ reason: "Solar" }));
    const back = addPeerEntry([e], refOf(proposed[2]), input({ reason: "Its chips segment is large", now: later(30) }));
    const st = peersState([e, back], proposed, bench);
    expect(st.peers.map((p) => p.cik)).toEqual([11, 12, 13]);
    expect(st.excluded).toEqual([]);
  });

  it("undo within 10 s, reset to the proposal, confirm blocked while open, reopen needs a reason", () => {
    const e = excludePeerEntry([], refOf(proposed[0]), input({ reason: "Not comparable" }));
    expect(undoPeersEntry([e], input({ now: later(11) }))).toBeNull();
    const u = undoPeersEntry([e], input({ now: later(5) }))!;
    expect(peersState([e, u], proposed).peers.length).toBe(3);

    expect(() => resetPeersEntry([], input({ reason: "x" }))).toThrow("Nothing to reset");
    const reset = resetPeersEntry([e], input({ reason: "Start over", now: later(40) }));
    expect(peersState([e, reset], proposed).peers.length).toBe(3);

    expect(() => confirmPeersEntry([], {}, input({ open: ["Computing figures (2 of 4)"] }))).toThrow("Settle first: Computing figures (2 of 4).");
    const c = confirmPeersEntry([], { peers: 3, ROIC: 0.3 }, input());
    expect(c).toMatchObject({ decision: "confirm_step", itemId: "step-6", snapshot: { peers: 3, ROIC: 0.3 } });
    expect(peersConfirmedInJournal([c])).toBe(true);
    expect(() => excludePeerEntry([c], refOf(proposed[0]), input({ reason: "x" }))).toThrow("confirmed");
    expect(() => reopenPeersEntry([c], " ", input())).toThrow(DecisionError);
    const ro = reopenPeersEntry([c], "Add a peer", input({ now: later(60) }));
    expect(peersConfirmedInJournal([c, ro])).toBe(false);
  });

  it("other steps' entries are ignored", () => {
    const e = excludePeerEntry([], refOf(proposed[0]), input({ reason: "x" }));
    expect(peersState([{ ...e, tool: "5-roic" }], proposed).peers.length).toBe(3);
  });
});
