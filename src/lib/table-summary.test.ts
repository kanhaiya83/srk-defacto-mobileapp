import { describe, expect, it } from "vitest";
import { fmtSummaryNumber, summarizeTable } from "./table-summary";

describe("summarizeTable", () => {
  it("computes weighted averages from the totals", () => {
    // Two rows: 40 bags / 2010 kg / ₹64,320 and 50 bags / 2510 kg / ₹80,772.
    const s = summarizeTable({ bags: 90, weight: 4520, amount: 145092 });
    expect(s.totalWeight).toBe(4520);
    expect(s.avgWeight).toBeCloseTo(50.2222, 4);
    expect(s.avgRate).toBeCloseTo(32.1, 4);
    expect(s.totalAmount).toBe(145092);
  });

  it("does not average the row averages", () => {
    // 2 bags at 100 kg/bag and 198 bags at 50 kg/bag: the mean of row averages
    // would be 75, the real average is 50.5.
    const s = summarizeTable({ bags: 200, weight: 200 + 9900 });
    expect(s.avgWeight).toBeCloseTo(50.5, 6);
  });

  it("leaves rate and amount empty when the table has no money", () => {
    const s = summarizeTable({ bags: 10, weight: 500 });
    expect(s.avgRate).toBeNull();
    expect(s.totalAmount).toBeNull();
    expect(s.avgWeight).toBe(50);
  });

  it("never divides by zero", () => {
    const s = summarizeTable({ bags: 0, weight: 0, amount: 0 });
    expect(s.totalWeight).toBe(0);
    expect(s.avgWeight).toBeNull();
    expect(s.avgRate).toBeNull();
    expect(s.totalAmount).toBe(0);
  });

  it("treats NaN and missing inputs as unknown", () => {
    const s = summarizeTable({ bags: NaN, weight: undefined, amount: null });
    expect(s).toEqual({ totalWeight: null, avgWeight: null, avgRate: null, totalAmount: null });
  });

  it("has no avg weight without bags", () => {
    expect(summarizeTable({ weight: 100, amount: 3000 }).avgWeight).toBeNull();
    expect(summarizeTable({ weight: 100, amount: 3000 }).avgRate).toBe(30);
  });
});

describe("fmtSummaryNumber", () => {
  it("uses Indian grouping with two decimals", () => {
    expect(fmtSummaryNumber(145092)).toBe("1,45,092.00");
    expect(fmtSummaryNumber(32.1)).toBe("32.10");
    expect(fmtSummaryNumber(0)).toBe("0.00");
  });
});
