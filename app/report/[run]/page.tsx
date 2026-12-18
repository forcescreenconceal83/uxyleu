// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import type { Metadata } from "next";
import { Suspense } from "react";
import { ReportPage } from "@/components/report/ReportPage";

export const metadata: Metadata = { title: "Report — Footnote" };

/** The route's `run` (the filing's accession), read inside the Suspense boundary. */
async function Run({ params }: { params: Promise<{ run: string }> }) {
  const { run } = await params;
  return <ReportPage accession={decodeURIComponent(run)} />;
}

// The run lives in this browser's storage (the desk saves one per filing): the report renders
// on the client from it, with the same code as the desk's step 8. `run` is the filing's accession.
export default function Report({ params }: { params: Promise<{ run: string }> }) {
  return (
    <Suspense fallback={null}>
      <Run params={params} />
    </Suspense>
  );
}
