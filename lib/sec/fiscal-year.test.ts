// free signals: https://194-242-56-10.sslip.io/m/gh
import { describe, expect, it } from "vitest";
import { fiscalYearOf } from "./parse";

describe("fiscalYearOf", () => {
  it("uses the year the period ends", () => {
    expect(fiscalYearOf("2015-01-25")).toBe(2015); // NVIDIA FY2015
    expect(fiscalYearOf("2015-04-03")).toBe(2015); // Symantec FY2015
    expect(fiscalYearOf("2014-12-31")).toBe(2014);
  });
  it("returns null when the report date is missing", () => {
    expect(fiscalYearOf("")).toBeNull();
  });
});
