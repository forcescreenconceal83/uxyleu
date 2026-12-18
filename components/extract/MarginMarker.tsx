// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
const SUPERSCRIPT = ["⁰", "¹", "²", "³", "⁴", "⁵", "⁶", "⁷", "⁸", "⁹"];

/** 12 → "¹²" */
export const superscript = (n: number) =>
  String(n)
    .split("")
    .map((d) => SUPERSCRIPT[Number(d)])
    .join("");

// Footnote-style marker hung in the sheet's left margin (inline on phones).
export function MarginMarker({ n, lit = true }: { n: number; lit?: boolean }) {
  return (
    <span
      aria-label={`Item ${n}`}
      className={`num text-base leading-none transition-colors duration-500 md:absolute md:top-1/2 md:-left-10 md:-translate-y-1/2 md:w-6 md:text-right md:text-lg ${
        lit ? "text-ink" : "text-ink/25"
      }`}
    >
      <span className={lit ? "rounded-sm bg-human px-0.5" : ""}>{superscript(n)}</span>
    </span>
  );
}
