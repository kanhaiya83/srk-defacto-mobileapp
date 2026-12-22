import { describe, expect, it } from "vitest";
import { splitConsumptionByRow } from "./prelot-rows";

describe("splitConsumptionByRow", () => {
  it("gives each row its own remaining instead of the entry total", () => {
    const a = { stock_ledger_id: "L1", bags_allocated: 5, allocated_weight: 260, date: "2026-10-11", consumed_by_lots: 0 };
    const b = { stock_ledger_id: "L1", bags_allocated: 10, allocated_weight: 520, date: "2026-10-11", consumed_by_lots: 0 };
    const m = splitConsumptionByRow([a, b]);
    expect(m.get(a)).toMatchObject({ consumedBags: 0, remainingBags: 5 });
    expect(m.get(b)).toMatchObject({ consumedBags: 0, remainingBags: 10 });
  });

  it("uses up the oldest row first and keeps entries apart", () => {
    const late = { stock_ledger_id: { _id: "L1" }, bags_allocated: 10, allocated_weight: 500, date: "2026-10-12", consumed_by_lots: 7, consumed_weight_by_lots: 350 };
    const early = { stock_ledger_id: "L1", bags_allocated: 5, allocated_weight: 250, date: "2026-10-10", consumed_by_lots: 7, consumed_weight_by_lots: 350 };
    const other = { stock_ledger_id: "L2", bags_allocated: 4, allocated_weight: 200, date: "2026-10-10", consumed_by_lots: 1, consumed_weight_by_lots: 50 };
    const m = splitConsumptionByRow([late, early, other]);
    expect(m.get(early)).toEqual({ consumedBags: 5, remainingBags: 0, consumedWeight: 250, remainingWeight: 0 });
    expect(m.get(late)).toEqual({ consumedBags: 2, remainingBags: 8, consumedWeight: 100, remainingWeight: 400 });
    expect(m.get(other)).toEqual({ consumedBags: 1, remainingBags: 3, consumedWeight: 50, remainingWeight: 150 });
  });
});
