import type { TableRowSource } from "@/lib/reference/nvda-fy2015";
import { formatConversion, parsePrinted } from "@/lib/units";

// A few rows of a filing table, as printed, with the source row highlighted
// and the unit conversion spelled out (CLAUDE.md rule 4).
export function TableExcerpt({ source, lit = true }: { source: TableRowSource; lit?: boolean }) {
  const negative = (parsePrinted(source.raw) ?? 0) < 0;
  return (
    <div>
      {source.caption && <p className="font-serif text-[17px] leading-relaxed text-ink md:text-lg">{source.caption}</p>}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[320px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-ink/15 text-muted">
              <th scope="col" className="py-1.5 pr-3 text-left font-normal">
                <span className="num text-[11px]">in thousands of $</span>
              </th>
              {source.columns.map((c) => (
                <th key={c} scope="col" className="num py-1.5 pl-3 text-right text-[11px] font-normal">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {source.rows.map((row) => (
              <tr key={row.label} className="border-b border-ink/8 last:border-0">
                <th scope="row" className="py-1.5 pr-3 text-left font-serif font-normal">
                  {row.highlight ? <span className={`hl ${lit ? "is-on" : ""}`}>{row.label}</span> : row.label}
                </th>
                {row.values.map((v, i) => (
                  <td key={i} className="num py-1.5 pl-3 text-right whitespace-nowrap">
                    {row.highlight && i === 0 ? <span className={`hl ${lit ? "is-on" : ""}`}>{v}</span> : v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="num mt-2 text-xs text-muted">
        {formatConversion(source.raw)}
        {negative && <span> · parentheses = negative as printed</span>}
      </p>
    </div>
  );
}
