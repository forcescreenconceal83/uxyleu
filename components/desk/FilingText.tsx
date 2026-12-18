import { superscript } from "@/components/extract/MarginMarker";
import { pageRef } from "@/lib/filing/exhibits";
import { normalize } from "@/lib/ai/verify";
import type { ContentBlock } from "@/lib/filing/pages";
import type { Section } from "@/lib/filing/sections";
import type { Status } from "@/lib/status";

/** An AI item anchored on a block of the sheet. */
export interface BlockMark {
  itemId: string;
  marker: number;
  quote: string;
  status: Status;
  selected: boolean;
  /** Found during this reading: the highlighter sweeps over it once. */
  fresh?: boolean;
}

const MARK_STYLE: Record<Status, string> = {
  ai: "bg-human/55",
  unverified: "bg-transparent outline outline-1 outline-dashed outline-ink/40",
  validated: "bg-human/25",
  rejected: "",
};

const markClass = (m: BlockMark) =>
  `rounded-[2px] text-inherit ${m.fresh && m.status === "ai" ? "mark-sweep" : MARK_STYLE[m.status]} ${m.selected ? "ring-2 ring-ink/70" : ""}`;

/**
 * Highlight each item's quote inside a paragraph (NVIDIA's MD&A has two items
 * in one paragraph); the whole paragraph if no quote can be placed exactly.
 */
function highlightText(text: string, marks: BlockMark[]): React.ReactNode {
  const live = marks.filter((m) => m.status !== "rejected");
  const placed = live
    .map((m) => ({ m, at: text.indexOf(m.quote.trim()), len: m.quote.trim().length }))
    .filter((p) => p.at >= 0)
    .sort((a, b) => a.at - b.at)
    // Overlapping quotes: the earlier one keeps the text.
    .filter((p, k, all) => k === 0 || p.at >= all[k - 1].at + all[k - 1].len);
  if (placed.length) {
    const out: React.ReactNode[] = [];
    let pos = 0;
    for (const { m, at, len } of placed) {
      out.push(text.slice(pos, at));
      out.push(
        <mark key={m.itemId} data-item-mark={m.itemId} className={markClass(m)}>
          {text.slice(at, at + len)}
        </mark>,
      );
      pos = at + len;
    }
    out.push(text.slice(pos));
    return <>{out}</>;
  }
  return live.length ? (
    <mark data-item-mark={live[0].itemId} className={markClass(live[0])}>
      {text}
    </mark>
  ) : (
    text
  );
}

function Markers({ marks }: { marks: BlockMark[] }) {
  if (!marks.length) return null;
  return (
    <span aria-hidden="true" className="num absolute top-0.5 -left-1 -translate-x-full pr-2 text-sm leading-none md:-left-4">
      {marks.map((m) => (
        <span key={m.itemId} data-item-mark={m.itemId} className={`ml-0.5 rounded-sm px-0.5 ${m.status === "rejected" ? "text-ink/30 line-through" : "bg-human text-ink"}`}>
          {superscript(m.marker)}
        </span>
      ))}
    </span>
  );
}

const NUMERIC = /^[\s$€£()\-–—.,%\d]+$/;

function PageMarker({ label }: { label: string | null }) {
  return (
    <div className="relative my-6 border-t border-dashed border-ink/15 first:mt-0" role="separator" aria-label={label ? `Page ${label}` : "Unnumbered page"}>
      <span className="num absolute -top-2 left-0 bg-canvas pr-2 text-[11px] leading-none text-muted md:-left-14 md:w-12 md:pr-0 md:text-right">
        {pageRef(label)}
      </span>
    </div>
  );
}

function Table({ rows, marks = [] }: { rows: string[][]; marks?: BlockMark[] }) {
  const live = marks.filter((m) => m.status !== "rejected");
  const rowMark = (cells: string[]) => {
    const row = normalize(cells.join(" | "));
    return live.find((m) => {
      const q = normalize(m.quote);
      return row.includes(q) || (q.includes(row) && row.length > 8);
    });
  };
  // Each row = one label cell + figures aligned to the right-most columns.
  // Rows with no figures at all are column headers ("January 25, 2015"…).
  const split = rows.map((row) => {
    const header = row.length >= 2 && row.every((c) => !NUMERIC.test(c));
    if (header) return { label: null, figures: row, header };
    if (row.length >= 2) return { label: row[0], figures: row.slice(1), header };
    return NUMERIC.test(row[0]) ? { label: null, figures: row, header } : { label: row[0], figures: [], header };
  });
  const width = Math.max(...split.map((r) => r.figures.length));
  return (
    <div className="scroll-light my-4 overflow-x-auto">
      <table className="w-full border-collapse text-[13px]">
        <tbody>
          {split.map(({ label, figures, header }, i) => {
            if (label !== null && !figures.length) {
              return (
                <tr key={i} className="border-b border-ink/6">
                  <td colSpan={width + 1} className="py-1 pr-3 font-serif text-[14px] text-ink/80">
                    {label}
                  </td>
                </tr>
              );
            }
            const mark = rowMark(rows[i]);
            return (
              <tr
                key={i}
                data-marked={mark ? "" : undefined}
                data-item-mark={mark?.itemId}
                className={`border-b border-ink/6 last:border-0 ${mark ? `${mark.fresh && mark.status === "ai" ? "row-sweep" : MARK_STYLE[mark.status]} ${mark.selected ? "outline-2 outline-ink/70" : ""}` : ""}`}
              >
                <td className="min-w-[9.5rem] py-1 pr-3 font-serif text-[14px]">{label}</td>
                {Array.from({ length: width - figures.length }, (_, k) => (
                  <td key={`pad-${k}`} />
                ))}
                {figures.map((c, k) => (
                  <td
                    key={k}
                    className={`py-1 pl-3 ${
                      header ? "text-right align-bottom font-serif text-[12px] text-muted" : NUMERIC.test(c) ? "num text-right whitespace-nowrap" : "font-serif"
                    }`}
                  >
                    {c}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// The selected section of the real filing, with printed page numbers in the
// margin and AI items highlighted with their superscript markers.
export function FilingText({ blocks, section, marks }: { blocks: ContentBlock[]; section: Section; marks?: Map<number, BlockMark[]> }) {
  const out: React.ReactNode[] = [];
  let page: string | null | undefined;
  blocks.slice(section.start, section.end).forEach((b, k) => {
    if (b.pageIndex !== undefined && b.page !== page) {
      page = b.page;
      out.push(<PageMarker key={`pg-${k}`} label={b.page} />);
    }
    const i = section.start + k;
    const blockMarks = marks?.get(i) ?? [];
    if (blockMarks.length) {
      out.push(
        <div key={k} id={`blk-${i}`} className="relative scroll-my-28">
          <Markers marks={blockMarks} />
          {b.kind === "table" ? (
            <Table rows={b.rows} marks={blockMarks} />
          ) : (
            <p className="my-3 font-serif text-[17px] leading-relaxed text-ink md:text-[17.5px]">{highlightText(b.text, blockMarks)}</p>
          )}
        </div>,
      );
    } else if (b.kind === "table") {
      out.push(<Table key={k} rows={b.rows} />);
    } else if (k === 0) {
      out.push(
        <h2 key={k} id="section-heading" tabIndex={-1} className="font-serif text-2xl leading-snug outline-none">
          {b.text}
        </h2>,
      );
    } else if (b.bold && b.text.length < 160) {
      out.push(
        <h3 key={k} className="mt-6 mb-2 font-serif text-lg font-semibold leading-snug">
          {b.text}
        </h3>,
      );
    } else {
      out.push(
        <p key={k} className="my-3 font-serif text-[17px] leading-relaxed text-ink md:text-[17.5px]">
          {b.text}
        </p>,
      );
    }
  });
  return <div className="mt-6">{out}</div>;
}
