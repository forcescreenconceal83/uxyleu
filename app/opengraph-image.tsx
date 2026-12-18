// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { ImageResponse } from "next/og";

export const alt = "Footnote — economic earnings from the 10-K, with a source for every number";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// White card, the serif title and the yellow footnote dot; no figures.
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 96, background: "#ffffff", color: "#0f172a" }}>
        <div style={{ display: "flex", alignItems: "flex-start", fontSize: 120, fontFamily: "Georgia, serif", letterSpacing: -2 }}>
          Footnote
          <div style={{ width: 34, height: 34, borderRadius: 34, background: "#f5c400", marginLeft: 10, marginTop: 18 }} />
        </div>
        <div style={{ marginTop: 28, fontSize: 40, color: "#5b6472" }}>Economic earnings from the 10-K, with a source for every number.</div>
        <div style={{ marginTop: 56, display: "flex", gap: 18, fontSize: 28, color: "#0f172a" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 16, height: 16, borderRadius: 16, background: "#2f5bea" }} />
            The machine reads
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginLeft: 24 }}>
            <div style={{ width: 16, height: 16, borderRadius: 16, background: "#f5c400" }} />
            The analyst decides
          </div>
        </div>
      </div>
    ),
    size,
  );
}
