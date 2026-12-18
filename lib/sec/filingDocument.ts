// free signals: https://194-242-56-10.sslip.io/m/gh
import "server-only";
import { parseFiling, type FilingDocument } from "@/lib/filing/document";
import { exhibit13FromIndex, incorporatesExhibit13, mergeExhibit } from "@/lib/filing/exhibits";
import { PARSER_VERSION } from "@/lib/filing/version";
import { cached } from "@/lib/serverCache";
import { secFetchText } from "./client";
import { filingDocumentUrl } from "./parse";

export { PARSER_VERSION };

export interface FilingDocumentResponse extends FilingDocument {
  source: { url: string; fetchedAt: string; exhibits?: { name: string; url: string }[] };
}

/**
 * A 10-K's primary document, parsed into pages and sections, with Exhibit 13
 * merged in when Items 7/8 incorporate it by reference. Filings never
 * change once accepted, so the parsed result (not the 2+ MB HTML) is cached
 * without expiry. EDGAR failures are thrown as SecUpstreamError / SecConfigError
 * and never cached.
 */
export async function getFilingDocument(
  cik: string,
  accession: string,
  primaryDocument: string,
): Promise<FilingDocumentResponse> {
  const url = filingDocumentUrl(cik, accession, primaryDocument);
  return cached("sec-filing", `${PARSER_VERSION}|${url}`, null, async () => {
    const html = await secFetchText(url);
    const doc = parseFiling(html);
    const fetchedAt = new Date().toISOString();
    // Items 7/8 incorporated by reference: merge the Annual Report filed as Exhibit 13.
    if (incorporatesExhibit13(doc)) {
      const base = url.slice(0, url.lastIndexOf("/") + 1);
      const exhibit = exhibit13FromIndex(await secFetchText(`${base}${accession}-index.htm`));
      if (exhibit) {
        const exUrl = base + exhibit;
        const merged = mergeExhibit(doc, parseFiling(await secFetchText(exUrl)));
        return { ...merged, source: { url, fetchedAt, exhibits: [{ name: "Exhibit 13", url: exUrl }] } };
      }
    }
    return { ...doc, source: { url, fetchedAt } };
  });
}
