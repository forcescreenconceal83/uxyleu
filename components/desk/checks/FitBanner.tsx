// free signals: https://194-242-56-10.sslip.io/m/gh
"use client";

import { fitFrom } from "@/lib/checks/applicability";
import { applicability } from "@/lib/finance/applicability";
import { useFacts } from "../reformulate/useFacts";

/** The banner in every step: the SIC screen, then the XBRL data signals once the facts are in (lib/checks/applicability.ts). */
export function FitBanner({ sic, cik, accession }: { sic: string | null | undefined; cik: string | null; accession: string | null }) {
  return cik && accession ? <WithFacts sic={sic} cik={cik} accession={accession} /> : <Banner sic={sic} facts={null} />;
}

function WithFacts({ sic, cik, accession }: { sic: string | null | undefined; cik: string; accession: string }) {
  const facts = useFacts(cik, accession);
  return <Banner sic={sic} facts={facts.status === "ready" ? facts.facts : null} />;
}

function Banner({ sic, facts }: { sic: string | null | undefined; facts: Parameters<typeof fitFrom>[1] }) {
  const fit = facts ? fitFrom(sic, facts) : null;
  const a = fit?.applicability ?? applicability(sic);
  // A SPAC by its SIC is blocked in step 1 (no banner); one found only in the data gets the banner.
  if (a.kind === "operating" || (a.kind === "blocked" && applicability(sic).kind === "blocked")) return null;
  return (
    <p role="note" data-applicability={a.kind} className="shrink-0 border-b border-human bg-human/30 px-4 py-1.5 text-center text-[14px] text-ink">
      <span className="mr-2 rounded-full bg-human px-2 py-0.5 text-[12px] font-medium">{a.badge}</span>
      {a.text}
      {fit?.disagree && <span className="block text-[13px] text-muted">{fit.reason}</span>}
    </p>
  );
}
