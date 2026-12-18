// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { beforeAll, describe, expect, it, vi } from "vitest";

const explainItem = vi.fn();
vi.mock("@/lib/ai/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/ai/server")>()),
  explainItem: (...a: unknown[]) => explainItem(...a),
  providerStatus: () => ({ configured: true, message: null, chain: [] }),
}));

const body = {
  cik: "849399",
  accession: "0000849399-15-000007",
  doc: "symc4315-10k.htm",
  item: { id: "i1", label: "Restructuring", category: "restructuring", amountAsPrinted: "252", unit: "millions", quote: "Restructuring | 252", blockIndex: 624, page: "48" },
};
let POST: typeof import("./route").POST;
// The route pulls in the whole server module: import it once, with time to spare under a parallel run.
beforeAll(async () => {
  ({ POST } = await import("./route"));
}, 30000);
const post = (b: unknown) => POST(new Request("http://localhost/api/ai/explain", { method: "POST", body: JSON.stringify(b) }));

describe("POST /api/ai/explain", () => {
  it("rejects malformed bodies before any model call", async () => {
    for (const bad of [{}, { ...body, accession: "x" }, { ...body, item: { ...body.item, blockIndex: -1 } }, { ...body, item: { ...body.item, quote: "q".repeat(5000) } }]) {
      expect((await post(bad)).status).toBe(400);
    }
    expect(explainItem).not.toHaveBeenCalled();
  });

  it("passes the regenerate flag and returns the explanation with its cache status", async () => {
    explainItem.mockResolvedValue({ value: { status: "verified" }, cached: true });
    const res = await post({ ...body, regenerate: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ explanation: { status: "verified" }, cached: true });
    expect(explainItem).toHaveBeenCalledWith("849399", "0000849399-15-000007", "symc4315-10k.htm", body.item, true, null);
  });

  it("passes the classification in force (explain.v3); rejects one with an unknown author", async () => {
    explainItem.mockResolvedValue({ value: { status: "verified" }, cached: false });
    const classification = { operating: "non-operating", recurring: "recurring", treatment: "no adjustment", by: "rule", rule: "Below-operating-income rule: …" };
    expect((await post({ ...body, classification })).status).toBe(200);
    expect(explainItem).toHaveBeenLastCalledWith("849399", "0000849399-15-000007", "symc4315-10k.htm", body.item, false, classification);
    expect((await post({ ...body, classification: { ...classification, by: "someone" } })).status).toBe(400);
  });
});
