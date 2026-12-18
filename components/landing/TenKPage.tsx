// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// A stylised 10-K page: grey text lines, optional highlighted lines and
// superscript footnote marks. Pure SVG, shared by the hero and the ledger.

export const PAGE_W = 400;
export const PAGE_H = 520;
const TOP = 96;
const STEP = 15;
const ROWS = 27;

/** y coordinate (in page units) of a text row, for positioning overlays. */
export const rowY = (row: number) => TOP + row * STEP;

// Deterministic "ragged" line widths so server and client render the same page.
function width(row: number) {
  if (row % 9 === 8) return 0; // paragraph break
  if (row % 9 === 7) return 150 + ((row * 37) % 90);
  return 300 + ((row * 53) % 28);
}

export function TenKPage({
  tone,
  marks = [],
  highlights = [],
  className = "",
}: {
  tone: "ink" | "paper";
  /** Rows that end in an animated footnote mark. */
  marks?: number[];
  /** Rows painted with a static highlighter stroke. */
  highlights?: number[];
  className?: string;
}) {
  const line = tone === "ink" ? "var(--color-night-mute)" : "var(--color-ink)";
  const lineOpacity = tone === "ink" ? 0.22 : 0.13;
  const sheet = tone === "ink" ? "var(--color-night-2)" : "var(--color-canvas)";

  return (
    <svg
      viewBox={`0 0 ${PAGE_W} ${PAGE_H}`}
      className={className}
      aria-hidden="true"
      preserveAspectRatio="xMidYMid meet"
    >
      <rect x="0.5" y="0.5" width={PAGE_W - 1} height={PAGE_H - 1} rx="4" fill={sheet} stroke={line} strokeOpacity={lineOpacity} />
      {/* Masthead */}
      <rect x="40" y="36" width="90" height="9" rx="1" fill={line} opacity={lineOpacity * 2.2} />
      <rect x="40" y="56" width="210" height="5" rx="1" fill={line} opacity={lineOpacity} />
      <rect x="290" y="36" width="70" height="5" rx="1" fill={line} opacity={lineOpacity} />

      {Array.from({ length: ROWS }, (_, r) => {
        const w = width(r);
        if (!w) return null;
        const y = rowY(r);
        const lit = highlights.includes(r);
        return (
          <g key={r}>
            {lit && <rect x="36" y={y - 5} width={w + 8} height="10" rx="1.5" fill="var(--color-human)" opacity="0.55" />}
            <rect x="40" y={y - 2} width={w} height="4" rx="1" fill={line} opacity={lit ? 0.55 : lineOpacity} />
          </g>
        );
      })}

      {marks.map((r, i) => (
        <text
          key={r}
          x={40 + width(r) + 5}
          y={rowY(r) - 3}
          className="fn-mark num"
          style={{ animationDelay: `${i * 1.1}s` }}
          fontSize="11"
          fill="var(--color-human)"
        >
          {i + 1}
        </text>
      ))}

      <rect x="185" y={PAGE_H - 26} width="30" height="4" rx="1" fill={line} opacity={lineOpacity} />
    </svg>
  );
}
