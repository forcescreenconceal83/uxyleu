import type { Status } from "@/lib/status";

export type { Status };

// Visible on every row and item page: an item stays "Proposed by AI" until
// the analyst decides (CLAUDE.md rule 8: never hide that a step is AI-generated).
export const STATUS_LABEL: Record<Status, string> = {
  ai: "Proposed by AI",
  validated: "Validated",
  rejected: "Rejected",
  unverified: "Unverified",
};

const DOT: Record<Status, string> = {
  ai: "bg-ai",
  validated: "bg-ok",
  rejected: "bg-bad",
  unverified: "border border-dashed border-current",
};

export function StatusDot({
  status,
  tone = "paper",
  showLabel = true,
}: {
  status: Status;
  tone?: "paper" | "ink";
  showLabel?: boolean;
}) {
  const label = STATUS_LABEL[status];
  return (
    <span data-status={status} title={label} className={`inline-flex items-center gap-1.5 text-[13px] ${status === "ai" ? "text-ai" : tone === "ink" ? "text-night-mute" : "text-muted"}`}>
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full transition-colors duration-700 ${DOT[status]}`} />
      {showLabel ? label : <span className="sr-only">{label}</span>}
    </span>
  );
}
