// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { SecConfigError, SecUpstreamError } from "@/lib/sec/client";

const getFilingDocument = vi.fn();
vi.mock("@/lib/sec/filingDocument", () => ({ getFilingDocument: (...a: unknown[]) => getFilingDocument(...a) }));

/** Call the route with getFilingDocument failing with `err`. */
async function callWith(err: Error) {
  getFilingDocument.mockImplementation(() => Promise.reject(err));
  const { GET } = await import("./route");
  return GET(new NextRequest("http://localhost/api/sec/filing?cik=1045810&accession=0001045810-15-000036&doc=nvda-2015x10k.htm"));
}

describe("GET /api/sec/filing errors", () => {
  it("an EDGAR outage is a typed, retryable 502 — not a generic 500", async () => {
    const res = await callWith(new SecUpstreamError("SEC responded 503 for https://www.sec.gov/…", 503));
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ kind: "sec_unavailable", upstreamStatus: 503, retryable: true, error: expect.stringMatching(/not responding/) });
  });

  it("a network failure is reported the same way", async () => {
    const res = await callWith(new SecUpstreamError("Network error calling SEC: getaddrinfo ENOTFOUND"));
    expect(await res.json()).toMatchObject({ kind: "sec_unavailable", upstreamStatus: null, retryable: true });
  });

  it("a missing document is a 404, not retryable", async () => {
    const res = await callWith(new SecUpstreamError("SEC responded 404", 404));
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ kind: "sec_not_found", retryable: false });
  });

  it("a missing SEC_USER_AGENT is a configuration error", async () => {
    const res = await callWith(new SecConfigError("SEC_USER_AGENT is not set."));
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ kind: "sec_config" });
  });
});
