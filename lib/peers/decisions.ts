// Step 6 decisions over the same append-only journal (CLAUDE.md rule 5), tool "6-peers": the
// analyst excludes, adds or replaces a peer (a reason each time), resets the list to the proposal,
// confirms or reopens the step. The peer list in force is folded from the journal over the code's
// proposal (lib/peers/propose.ts), so a reload replays to the same list; undo (10 s) and reset are
// new entries. Pure, unit-tested.

import { UNDO_WINDOW_MS } from "../decisions";
import { DecisionError, type JournalAction, type JournalEntry } from "../journal";
import type { Proposal } from "./propose";

export const PEERS_DECISIONS_VERSION = "peers.v1";

/** A peer as the desk holds it: proposed by the rules, or brought in by the analyst. */
export interface PeerRef {
  cik: number;
  name: string;
  ticker: string | null;
  sic: string | null;
  accession: string;
  doc: string;
  reportDate: string;
  by: "rule" | "analyst";
  /** The proposal's reasons (rule), or the analyst's reason. */
  why: string[];
  /** The proposal it came from (revenue, SIC description), when it has one. */
  proposal: Proposal | null;
}

export type PeerJournal = NonNullable<JournalEntry["peer"]>;

export const refOf = (p: Proposal): PeerRef => ({ cik: p.cik, name: p.name, ticker: p.ticker, sic: p.sic, accession: p.filing.accession, doc: p.filing.primaryDocument, reportDate: p.filing.reportDate, by: "rule", why: p.why, proposal: p });
export const journalPeer = (p: PeerRef): PeerJournal => ({ cik: p.cik, name: p.name, ticker: p.ticker, sic: p.sic, accession: p.accession, doc: p.doc, reportDate: p.reportDate });

const isMine = (e: JournalEntry) => e.tool === "6-peers";
const CHANGES = new Set<JournalAction>(["add_peer", "remove_peer", "replace_peer", "reset_step", "confirm_step", "reopen"]);

export interface PeersHistoryRow {
  entry: JournalEntry;
  undone: boolean;
}

export interface PeersState {
  peers: PeerRef[];
  /** Excluded peers (rule or analyst), with the reason, newest last. */
  excluded: { peer: PeerRef; reason: string; at: string }[];
  confirmed: boolean;
  history: PeersHistoryRow[];
  lastChange: JournalEntry | null;
}

const undoneIds = (mine: JournalEntry[]) => new Set(mine.filter((e) => e.decision === "undo" && e.undoes).map((e) => e.undoes!));

/** Fold the step-6 journal over the proposed peers (in proposal order; added peers at the end, a replacement in its predecessor's place). */
export function peersState(journal: JournalEntry[], proposed: Proposal[], bench: Proposal[] = []): PeersState {
  const mine = journal.filter(isMine);
  const undone = undoneIds(mine);
  const known = new Map([...proposed, ...bench].map((p) => [p.cik, p]));
  const asRef = (j: PeerJournal, reason: string | null): PeerRef => {
    const p = known.get(j.cik);
    return { ...j, by: "analyst", why: [reason ?? ""], proposal: p && p.filing.accession === j.accession ? p : null };
  };
  let peers = proposed.map(refOf);
  let excluded: PeersState["excluded"] = [];
  let confirmed = false;
  let lastChange: JournalEntry | null = null;
  const drop = (cik: number, reason: string, at: string) => {
    const was = peers.find((p) => p.cik === cik);
    if (!was) return -1;
    excluded = [...excluded.filter((x) => x.peer.cik !== cik), { peer: was, reason, at }];
    const i = peers.indexOf(was);
    peers = peers.filter((p) => p !== was);
    return i;
  };
  for (const e of mine) {
    if (undone.has(e.id)) continue;
    const reason = e.reason ?? "";
    if (e.decision === "remove_peer" && e.peer) {
      drop(e.peer.cik, reason, e.at);
    } else if (e.decision === "add_peer" && e.peer && !peers.some((p) => p.cik === e.peer!.cik)) {
      peers = [...peers, asRef(e.peer, reason)];
      excluded = excluded.filter((x) => x.peer.cik !== e.peer!.cik);
    } else if (e.decision === "replace_peer" && e.peer?.replaces && !peers.some((p) => p.cik === e.peer!.cik)) {
      const i = drop(e.peer.replaces.cik, reason, e.at);
      const next = asRef(e.peer, reason);
      peers = i < 0 ? [...peers, next] : [...peers.slice(0, i), next, ...peers.slice(i)];
      excluded = excluded.filter((x) => x.peer.cik !== e.peer!.cik);
    } else if (e.decision === "reset_step") {
      peers = proposed.map(refOf);
      excluded = [];
      confirmed = false;
    } else if (e.decision === "confirm_step") {
      confirmed = true;
    } else if (e.decision === "reopen") {
      confirmed = false;
    }
    if (CHANGES.has(e.decision)) lastChange = e;
  }
  return { peers, excluded, confirmed, history: mine.map((entry) => ({ entry, undone: undone.has(entry.id) })), lastChange };
}

function entry(decision: JournalAction, itemId: string, itemLabel: string, reason: string | null, now: Date, extra: Partial<JournalEntry> = {}): JournalEntry {
  const at = now.toISOString();
  return {
    id: `${at}:${itemId}:6:${decision}`,
    at,
    tool: "6-peers",
    itemId,
    itemLabel,
    aiProposal: null,
    decision,
    reason,
    newAmountM: null,
    provider: "",
    model: "",
    promptVersion: PEERS_DECISIONS_VERSION,
    chunkTokens: 0,
    ...extra,
  };
}

const needReason = (reason: string | undefined, text: string) => {
  const r = reason?.trim();
  if (!r) throw new DecisionError(text);
  return r;
};

const label = (p: { name: string; ticker: string | null }) => (p.ticker ? `${p.name} (${p.ticker})` : p.name);

export interface PeersInput {
  proposed: Proposal[];
  bench?: Proposal[];
  reason?: string;
  now?: Date;
  /** The run's own CIK: never its own peer. */
  runCik?: number;
}

/** Exclude a peer from the list; a reason is mandatory. */
export function excludePeerEntry(journal: JournalEntry[], peer: PeerRef, input: PeersInput): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why this peer is not comparable.");
  const st = peersState(journal, input.proposed, input.bench);
  if (st.confirmed) throw new DecisionError("Step 6 is confirmed: use “Change decision” first.");
  if (!st.peers.some((p) => p.cik === peer.cik)) throw new DecisionError("This company is not in the peer list.");
  return entry("remove_peer", `peer:${peer.cik}`, label(peer), reason, input.now ?? new Date(), { peer: journalPeer(peer) });
}

/** Add a peer (from the bench, or a company found by ticker); a reason is mandatory. */
export function addPeerEntry(journal: JournalEntry[], peer: PeerRef, input: PeersInput): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why this company is a comparable peer.");
  const st = peersState(journal, input.proposed, input.bench);
  if (st.confirmed) throw new DecisionError("Step 6 is confirmed: use “Change decision” first.");
  if (peer.cik === input.runCik) throw new DecisionError("A company is not its own peer.");
  if (st.peers.some((p) => p.cik === peer.cik)) throw new DecisionError("This company is already a peer.");
  return entry("add_peer", `peer:${peer.cik}`, label(peer), reason, input.now ?? new Date(), { peer: journalPeer(peer) });
}

/** Replace one peer with another, in its place; one reason, one entry. */
export function replacePeerEntry(journal: JournalEntry[], out: PeerRef, peer: PeerRef, input: PeersInput): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why the replacement is more comparable.");
  const st = peersState(journal, input.proposed, input.bench);
  if (st.confirmed) throw new DecisionError("Step 6 is confirmed: use “Change decision” first.");
  if (!st.peers.some((p) => p.cik === out.cik)) throw new DecisionError("This company is not in the peer list.");
  if (peer.cik === input.runCik) throw new DecisionError("A company is not its own peer.");
  if (st.peers.some((p) => p.cik === peer.cik)) throw new DecisionError("This company is already a peer.");
  return entry("replace_peer", `peer:${peer.cik}`, `${label(peer)} replaces ${label(out)}`, reason, input.now ?? new Date(), { peer: { ...journalPeer(peer), replaces: { cik: out.cik, name: out.name } } });
}

/** "Reset step 6": back to the proposed peers; one reason, one entry. */
export function resetPeersEntry(journal: JournalEntry[], input: PeersInput): JournalEntry {
  const reason = needReason(input.reason, "Say briefly why you reset step 6.");
  const st = peersState(journal, input.proposed, input.bench);
  const same = st.peers.length === input.proposed.length && st.peers.every((p, i) => p.cik === input.proposed[i].cik);
  if (same && !st.confirmed) throw new DecisionError("Nothing to reset: the peers are as proposed.");
  return entry("reset_step", "step-6", "Step 6 — the peer list", reason, input.now ?? new Date());
}

/** Confirm the peers; the benchmark's figures are kept with the entry. */
export function confirmPeersEntry(journal: JournalEntry[], snapshot: Record<string, number>, input: PeersInput & { open?: string[] }): JournalEntry {
  const st = peersState(journal, input.proposed, input.bench);
  if (st.confirmed) throw new DecisionError("Step 6 is already confirmed: use “Change decision” first.");
  if (input.open?.length) throw new DecisionError(`Settle first: ${input.open.join("; ")}.`);
  return entry("confirm_step", "step-6", "Step 6 — peer benchmark", input.reason?.trim() || null, input.now ?? new Date(), { snapshot });
}

/** Reopen a confirmed step 6; reversing a decision needs a reason. */
export function reopenPeersEntry(journal: JournalEntry[], reason: string, input: PeersInput): JournalEntry {
  if (!peersState(journal, input.proposed, input.bench).confirmed) throw new DecisionError("Step 6 is not confirmed yet.");
  return entry("reopen", "step-6", "Step 6 — peer benchmark", needReason(reason, "Say briefly why you change this decision."), input.now ?? new Date());
}

/** Undo the latest step-6 change within 10 s; null when too late. */
export function undoPeersEntry(journal: JournalEntry[], input: PeersInput): JournalEntry | null {
  const now = input.now ?? new Date();
  const last = peersState(journal, input.proposed, input.bench).lastChange;
  if (!last || now.getTime() - Date.parse(last.at) > UNDO_WINDOW_MS) return null;
  return entry("undo", last.itemId, last.itemLabel, `Undo ${last.decision.replace("_", " ")}`, now, { undoes: last.id });
}

/** Step 6 confirmed, from the journal alone (the desk's step order). */
export function peersConfirmedInJournal(journal: JournalEntry[]): boolean {
  const mine = journal.filter(isMine);
  const undone = undoneIds(mine);
  let confirmed = false;
  for (const e of mine) {
    if (undone.has(e.id)) continue;
    if (e.decision === "confirm_step") confirmed = true;
    else if (e.decision === "reopen" || e.decision === "reset_step") confirmed = false;
  }
  return confirmed;
}
