// free signals: https://194-242-56-10.sslip.io/m/gh
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { SecConfigError, SecUpstreamError } from "@/lib/sec/client";

const proposePeersFor = vi.fn();
vi.mock("@/lib/peers/sec", async (orig) => ({ ...(await orig<typeof import("@/lib/peers/sec")>()), proposePeersFor: (...a: unknown[]) => proposePeersFor(...a) }));

async function callWith(err: Error) {
  proposePeersFor.mockImplementation(() => Promise.reject(err));
  const { GET } = await import("./route");
  return GET(new NextRequest("http://localhost/api/peers/propose?cik=1326801&name=Meta&sic=7370&periodEnd=2025-12-31&revenueM=200966"));
}

describe("GET /api/peers/propose errors: always an answer the desk can show", () => {
  it("the run's company list could not be read in time: 504, retryable", async () => {
    const { PeerSearchError } = await import("@/lib/peers/sec");
    const res = await callWith(new PeerSearchError("EDGAR's company search did not answer in time for SIC 7370.", "timeout"));
    expect(res.status).toBe(504);
    expect(await res.json()).toEqual({ error: "EDGAR's company search did not answer in time for SIC 7370.", kind: "timeout", retryable: true });
  });

  it("a SEC request over its time limit: 504", async () => {
    const res = await callWith(new SecUpstreamError("SEC did not answer within 60 s for https://data.sec.gov/…", undefined, "timeout"));
    expect(res.status).toBe(504);
    expect(await res.json()).toMatchObject({ kind: "timeout", retryable: true });
  });

  it("a SEC refusal (429) names it: 502", async () => {
    const res = await callWith(new SecUpstreamError("SEC responded 429 for https://www.sec.gov/…", 429));
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ kind: "upstream", status: 429, retryable: true, error: expect.stringMatching(/HTTP 429: requests refused or rate-limited/) });
  });

  it("a missing SEC_USER_AGENT: 500, not retryable", async () => {
    const res = await callWith(new SecConfigError("SEC_USER_AGENT is not set."));
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ kind: "config", retryable: false });
  });

  it("passes a budget deadline to the proposal", async () => {
    proposePeersFor.mockResolvedValue({ run: {}, group: "sic4", peers: [], bench: [], rejected: [], notes: [] });
    const { GET } = await import("./route");
    const before = Date.now();
    await GET(new NextRequest("http://localhost/api/peers/propose?cik=1045810&name=NVIDIA&sic=3674&periodEnd=2026-01-25&revenueM=215938"));
    const budget = proposePeersFor.mock.calls.at(-1)![1] as { deadline: number };
    expect(budget.deadline - before).toBeGreaterThanOrEqual(239_000);
    expect(budget.deadline - before).toBeLessThanOrEqual(241_000);
  });
});
