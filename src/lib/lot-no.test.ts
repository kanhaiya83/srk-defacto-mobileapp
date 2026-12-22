import { describe, expect, it } from "vitest";
import { compareLotNo } from "./lot-no";

describe("compareLotNo", () => {
  it("orders a pre-lot's lots after its first one, and numerically", () => {
    const lots = ["13", "12-10", "12", "12-2", "9"].map((lot_no) => ({ lot_no }));
    expect(lots.sort(compareLotNo).map((l) => l.lot_no)).toEqual(["9", "12", "12-2", "12-10", "13"]);
  });

  it("prefers the pre-lot number and sequence when given", () => {
    expect(compareLotNo({ lot_no: "x", prelot_no: 3, lot_seq: 2 }, { lot_no: "y", prelot_no: 3, lot_seq: 1 })).toBeGreaterThan(0);
  });
});
