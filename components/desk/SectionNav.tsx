"use client";

import { pageSpan } from "@/lib/filing/exhibits";
import type { Section } from "@/lib/filing/sections";

// Short names for the items analysts reach for; others use the printed title.
const ITEM_NAMES: Record<string, string> = {
  "1": "Business",
  "1A": "Risk factors",
  "7": "MD&A",
  "7A": "Market risk",
  "8": "Financial statements",
  "15": "Exhibits & schedules",
};

const STATEMENT_NAMES: Record<string, string> = {
  "stmt-cash-flows": "Cash flows",
  "stmt-income": "Income statement",
  "stmt-comprehensive": "Comprehensive income",
  "stmt-balance-sheet": "Balance sheet",
  "stmt-equity": "Shareholders’ equity",
};

/** EDGAR often prints headings in capitals; show them in sentence-ish case. */
function readable(title: string) {
  if (title !== title.toUpperCase()) return title;
  const lower = title.toLowerCase();
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function sectionLabel(s: Section): string {
  if (s.kind === "item") return `Item ${s.number} · ${ITEM_NAMES[s.number!] ?? readable(s.title)}`;
  if (s.kind === "note") return `Note ${s.number} · ${readable(s.title)}`;
  if (s.kind === "statement") return STATEMENT_NAMES[s.id] ?? s.title;
  return s.title;
}

/** Items found without an "Item N." heading say where their pages came from. */
const VIA: Record<NonNullable<Section["via"]>, string> = {
  "cross-reference": "from the cross-reference index",
  "chapter-title": "from the chapter title",
};

export const pageRange = (s: Section) => pageSpan(s.pageFrom, s.pageTo);

interface Group {
  title: string;
  sections: Section[];
  collapsed?: boolean;
}

/** MD&A, the statements (cash flows first), the Notes, then everything else. */
export function groupSections(sections: Section[]): Group[] {
  const mdna = sections.filter((s) => s.kind === "item" && (s.number === "7" || s.number === "7A"));
  const statements = sections
    .filter((s) => s.kind === "statement")
    .sort((a, b) => Number(b.id === "stmt-cash-flows") - Number(a.id === "stmt-cash-flows"));
  const notes = sections.filter((s) => s.kind === "note");
  const used = new Set([...mdna, ...statements, ...notes]);
  const other = sections.filter((s) => !used.has(s));
  return [
    { title: "MD&A", sections: mdna },
    { title: "Financial statements", sections: statements },
    { title: "Notes", sections: notes },
    { title: "Other items", sections: other, collapsed: other.some((s) => s.kind === "item") },
  ].filter((g) => g.sections.length);
}

/** Navigation order used by the [ and ] keys. */
export const navOrder = (sections: Section[]) => groupSections(sections).flatMap((g) => g.sections);

export function SectionNav({
  sections,
  activeId,
  onSelect,
  variant,
  reading = [],
  found,
}: {
  sections: Section[];
  activeId: string | null;
  onSelect: (id: string) => void;
  variant: "column" | "select";
  /** Sections the AI is reading right now, in filing order: they light up one after another. */
  reading?: string[];
  /** Sections where items were found: a steady yellow dot. */
  found?: Set<string>;
}) {
  const groups = groupSections(sections);

  if (variant === "select") {
    return (
      <label className="flex items-center gap-3 border-b border-ink/10 pb-4 text-[15px]">
        <span className="font-serif text-muted">Section</span>
        <select
          value={activeId ?? ""}
          onChange={(e) => onSelect(e.target.value)}
          className="min-w-0 flex-1 rounded-sm border border-ink/15 bg-transparent px-2 py-1.5 text-[14px] text-ink"
        >
          {groups.map((g) => (
            <optgroup key={g.title} label={g.title}>
              {g.sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {sectionLabel(s)} {pageRange(s) && `(${pageRange(s)})`}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
    );
  }

  const order = new Map(reading.map((id, k) => [id, k]));
  const entry = (s: Section) => {
    const active = s.id === activeId;
    const k = order.get(s.id);
    const lit = found?.has(s.id);
    return (
      <li key={s.id}>
        <button
          type="button"
          onClick={() => onSelect(s.id)}
          aria-current={active ? "true" : undefined}
          data-nav-id={s.id}
          className={`group flex w-full items-baseline gap-2.5 rounded-sm px-2 py-1.5 text-left text-[14px] leading-snug transition-colors ${
            active ? "text-ink" : "text-muted hover:text-ink"
          }`}
        >
          <span
            aria-hidden="true"
            // Reading: a yellow wave down the sections of the chunk in flight; found: a steady dot.
            style={k !== undefined ? ({ "--i": k } as React.CSSProperties) : undefined}
            className={`relative top-[-1px] inline-block size-1.5 shrink-0 rounded-full transition-colors duration-700 ${
              k !== undefined ? "nav-reading" : lit ? "bg-human" : active ? "bg-canvas/70" : "bg-transparent"
            }`}
          />
          <span className={`line-clamp-2 min-w-0 flex-1 ${active ? "underline decoration-human decoration-2 underline-offset-4" : ""}`}>
            {sectionLabel(s)}
            {s.via && <span className="inline-block w-full text-[11px] text-muted">{VIA[s.via]}</span>}
          </span>
          <span className="num shrink-0 text-[11px] text-muted">{pageRange(s)}</span>
        </button>
      </li>
    );
  };

  return (
    <nav aria-label="Filing sections" className="text-ink">
      <h2 className="px-2 pb-1 font-serif text-[22px] text-ink">Contents</h2>
      {reading.length > 0 && (
        <p aria-live="polite" className="flex items-center gap-2 px-2 pb-1 text-[13px] text-ai">
          Reading {reading.length === 1 ? "1 section" : `${reading.length} sections`}
        </p>
      )}
      {groups.map((g) =>
        g.collapsed ? (
          <details key={g.title} className="mt-4" open={g.sections.some((s) => s.id === activeId)}>
            <summary className="cursor-pointer px-2 py-1 font-serif text-[16px] text-muted">{g.title}</summary>
            <ul>{g.sections.map(entry)}</ul>
          </details>
        ) : (
          <section key={g.title} className="mt-4" aria-label={g.title}>
            <h3 className="px-2 py-1 font-serif text-[16px] text-ink/80">{g.title}</h3>
            <ul>{g.sections.map(entry)}</ul>
          </section>
        ),
      )}
      <p className="mt-4 px-2 text-[12px] text-muted">
        <kbd className="num">[</kbd> and <kbd className="num">]</kbd> move between sections
      </p>
    </nav>
  );
}
