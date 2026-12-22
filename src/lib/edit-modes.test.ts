import { describe, expect, it } from "vitest";
import { clampReduced, rowFloors, sameRows, summarizeChanges } from "./edit-modes";

describe("rowFloors", () => {
  it("lets an entry's rows go down only to what lots have used", () => {
    const a = { id: "a", ledger: "L1", bags: 5, weight: 250 };
    const b = { id: "b", ledger: "L1", bags: 10, weight: 500 };
    const c = { id: "c", ledger: "L2", bags: 4, weight: 200 };
    const used = new Map([["L1", { bags: 7, weight: 350 }]]);
    const f = rowFloors([a, b, c], used);
    // The other row of L1 already covers 10 of the 7 used, and vice versa 5 of 7.
    expect(f.get(a)).toEqual({ bags: 0, weight: 0 });
    expect(f.get(b)).toEqual({ bags: 2, weight: 100 });
    expect(f.get(c)).toEqual({ bags: 0, weight: 0 });
  });

  it("puts the whole use on the rows still kept", () => {
    const a = { id: "a", ledger: "L1", bags: 5, weight: 250 };
    const b = { id: "b", ledger: "L1", bags: 10, weight: 500 };
    const used = new Map([["L1", { bags: 7, weight: 350 }]]);
    const f = rowFloors([a, b], used, (r) => r.id === "a");
    expect(f.get(b)).toEqual({ bags: 7, weight: 350 });
    // A removed row would have to hold 7 - 10 → 0 to come back.
    expect(f.get(a)).toEqual({ bags: 0, weight: 0 });
  });
});

describe("clampReduced", () => {
  it("never goes above the saved value or below the floor", () => {
    expect(clampReduced(12, 2, 10)).toBe(10);
    expect(clampReduced(1, 2, 10)).toBe(2);
    expect(clampReduced(6, 2, 10)).toBe(6);
    expect(clampReduced(NaN, 0, 10)).toBe(0);
  });
});

describe("summarizeChanges", () => {
  const saved = [
    { id: "a", ledger: "L1", bags: 10, weight: 500 },
    { id: "b", ledger: "L2", bags: 4, weight: 200 },
  ];

  it("counts new rows as added", () => {
    const s = summarizeChanges(saved, [...saved, { ledger: "L3", bags: 3, weight: 150.25 }]);
    expect(s).toMatchObject({ addedRows: 1, addedBags: 3, addedWeight: 150.25, deletedRows: 0, removedBags: 0 });
  });

  it("counts deletions, reductions and rows brought to zero as removed", () => {
    const s = summarizeChanges(saved, [{ id: "a", ledger: "L1", bags: 6, weight: 300 }]);
    expect(s).toMatchObject({ addedRows: 0, deletedRows: 1, reducedRows: 1, removedBags: 8, removedWeight: 400 });
    const z = summarizeChanges(saved, [{ id: "a", ledger: "L1", bags: 0, weight: 0 }, saved[1]]);
    expect(z).toMatchObject({ deletedRows: 1, reducedRows: 0, removedBags: 10 });
  });
});

describe("sameRows", () => {
  it("compares the named fields, numbers to the paisa", () => {
    const a = [{ id: "a", bags: 1, weight: 10.001, date: "2026-12-01" }];
    expect(sameRows(a, [{ id: "a", bags: 1, weight: 10, date: "2026-12-01" }], ["id", "bags", "weight", "date"])).toBe(true);
    expect(sameRows(a, [{ id: "a", bags: 1, weight: 10, date: "2026-12-02" }], ["id", "bags", "weight", "date"])).toBe(false);
    expect(sameRows(a, [], ["id"])).toBe(false);
  });
});
