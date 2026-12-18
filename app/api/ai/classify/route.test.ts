// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { beforeAll, describe, expect, it, vi } from "vitest";

const classifyItem = vi.fn();
vi.mock("@/lib/ai/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/ai/server")>()),
  classifyItem: (...a: unknown[]) => classifyItem(...a),
  providerStatus: () => ({ configured: true, message: null, chain: [] }),
}));

const body = {
  cik: "849399",
  accession: "0000849399-15-000007",
  doc: "symc4315-10k.htm",
  item: {
    id: "i1",
    label: "Restructuring",
    category: "restructuring",
    amountAsPrinted: "252",
    unit: "millions",
    amountM: 252,
    negative: false,
    quote: "Restructuring | 252",
    blockIndex: 624,
    page: "48",
    proposedAdjustment: "add back to operating income",
  },
};
let POST: typeof import("./route").POST;
// The route pulls in the whole server module: import it once, with time to spare under a parallel run.
beforeAll(async () => {
  ({ POST } = await import("./route"));
}, 30000);
const post = (b: unknown) => POST(new Request("http://localhost/api/ai/classify", { method: "POST", body: JSON.stringify(b) }));

describe("POST /api/ai/classify", () => {
  it("rejects malformed bodies before any model call", async () => {
    for (const bad of [{}, { ...body, doc: "../x" }, { ...body, item: { ...body.item, negative: "no" } }, { ...body, item: { ...body.item, amountM: undefined } }]) {
      expect((await post(bad)).status).toBe(400);
    }
    expect(classifyItem).not.toHaveBeenCalled();
  });

  it("passes the regenerate flag and returns the classification with its cache status", async () => {
    classifyItem.mockResolvedValue({ value: { treatment: "add back to operating income" }, cached: false });
    const res = await post({ ...body, regenerate: true });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ classification: { treatment: "add back to operating income" }, cached: false });
    expect(classifyItem).toHaveBeenCalledWith("849399", "0000849399-15-000007", "symc4315-10k.htm", body.item, true);
  });
});
