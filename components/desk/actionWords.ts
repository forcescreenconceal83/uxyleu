import type { JournalAction } from "@/lib/journal";

/** How each journal action reads on the desk (journal panel, item timeline). */
export const ACTION_WORD: Record<JournalAction, string> = {
  accept: "Accepted",
  modify: "Amount edited",
  reject: "Rejected",
  regenerate: "Regenerated",
  explain: "Explanation requested",
  explain_regenerate: "Explanation regenerated",
  reopen: "Decision changed",
  undo: "Undone",
  reset: "All decisions reset",
  carry_over: "Kept from the previous run",
  set_threshold: "Confidence threshold set",
  set_assumption: "Assumption changed",
  map_line: "Line mapped",
  map_line_bulk: "AI proposals confirmed",
  revert: "Reverted to the proposal",
  reset_step: "Step reset",
  confirm_step: "Step confirmed",
  confirm_check: "Check confirmed",
  send_back: "Sent back to its step",
  sign_off: "Report signed off",
  add_peer: "Peer added",
  remove_peer: "Peer excluded",
  replace_peer: "Peer replaced",
};
