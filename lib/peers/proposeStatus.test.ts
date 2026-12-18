// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { CLIENT_TIMEOUT_TEXT, PROPOSE_CLIENT_TIMEOUT_MS, proposeErrorText, proposeWaitText } from "./proposeStatus";

describe("step 6 proposal status", () => {
  it("shows the time elapsed once the wait is noticeable", () => {
    expect(proposeWaitText(3)).toBe("Proposing peers from EDGAR (company lists by SIC code, revenue frames, submissions)…");
    expect(proposeWaitText(45)).toMatch(/… 45 s\. EDGAR can be slow; the step gives up after 290 s and says why\.$/);
  });

  it("the browser gives up after the server's own limits (240 s budget, 300 s maxDuration)", () => {
    expect(PROPOSE_CLIENT_TIMEOUT_MS).toBeGreaterThan(240_000);
    expect(PROPOSE_CLIENT_TIMEOUT_MS).toBeLessThan(300_000);
    expect(CLIENT_TIMEOUT_TEXT).toMatch(/after 290 s/);
  });

  it("uses the server's message, else one written from the status", () => {
    expect(proposeErrorText(504, { error: "EDGAR's company search did not answer in time for SIC 7370." })).toBe("EDGAR's company search did not answer in time for SIC 7370.");
    expect(proposeErrorText(504, null)).toMatch(/did not finish the peer proposal in time/);
    expect(proposeErrorText(429, {})).toMatch(/HTTP 429/);
    expect(proposeErrorText(500, { error: 3 })).toBe("Peer proposal failed (HTTP 500). Retry, or add peers with the search below.");
  });
});
