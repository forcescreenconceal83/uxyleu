// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Split a verbatim quote into plain and highlighted runs.

export interface Run {
  text: string;
  highlighted: boolean;
}

export function splitHighlights(text: string, marks: string[]): Run[] {
  if (!marks.length) return [{ text, highlighted: false }];
  const escaped = marks.map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return text
    .split(new RegExp(`(${escaped.join("|")})`))
    .filter(Boolean)
    .map((t) => ({ text: t, highlighted: marks.includes(t) }));
}
