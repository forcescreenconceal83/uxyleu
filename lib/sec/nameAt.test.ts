import { describe, expect, it } from "vitest";
import { nameAt } from "./names";

// EDGAR's record for CIK 849399 (submissions JSON, formerNames).
const genDigital = {
  name: "Gen Digital Inc.",
  formerNames: [
    { name: "NortonLifeLock Inc.", from: "2019-11-04T05:00:00.000Z", to: "2022-10-12T04:00:00.000Z" },
    { name: "SYMANTEC CORP", from: "1995-05-09T04:00:00.000Z", to: "2019-10-24T04:00:00.000Z" },
  ],
};

describe("company name at the filing date", () => {
  it("uses the name in force when the 10-K was filed", () => {
    expect(nameAt(genDigital, "2015-05-19")).toBe("SYMANTEC CORP");
    expect(nameAt(genDigital, "2021-05-21")).toBe("NortonLifeLock Inc.");
  });

  it("uses the current name after the last change, and when dates are missing", () => {
    expect(nameAt(genDigital, "2025-05-16")).toBe("Gen Digital Inc.");
    expect(nameAt(genDigital, "")).toBe("Gen Digital Inc.");
    expect(nameAt({ name: "NVIDIA CORP", formerNames: [] }, "2015-03-18")).toBe("NVIDIA CORP");
  });
});
