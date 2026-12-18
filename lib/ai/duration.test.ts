import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { REQUEST_BUDGET_MS, callTimeoutMs } from "./server";

// Vercel (Fluid compute) stops a function at its maxDuration: 300 s at most on
// Hobby, 800 s on Pro. Every model call must end well before that.
const VERCEL_HOBBY_MAX_S = 300;
const ROUTES = ["extract", "plan", "regenerate", "explain"].map((r) => path.join(process.cwd(), "app/api/ai", r, "route.ts"));

describe("AI route durations", () => {
  it.each(ROUTES)("%s declares maxDuration within the Hobby limit and above the request budget", (file) => {
    const maxDuration = Number(/export const maxDuration = (\d+);/.exec(readFileSync(file, "utf8"))?.[1]);
    expect(maxDuration).toBeLessThanOrEqual(VERCEL_HOBBY_MAX_S);
    expect(maxDuration * 1000).toBeGreaterThan(REQUEST_BUDGET_MS);
  });

  it("keeps one LLM call inside the request budget", () => {
    expect(callTimeoutMs()).toBe(180000);
    expect(callTimeoutMs()).toBeLessThan(REQUEST_BUDGET_MS);
  });
});
