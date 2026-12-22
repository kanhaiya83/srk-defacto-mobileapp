import { describe, expect, it } from "vitest";
import { billsOfInward } from "./bill-share";

const bill = {
  _id: "b1",
  total_bags: 100,
  bill_weight: 1000,
  amount: 100000,
  amount_before_gst: 100000,
  amount_after_gst: 105000,
  igst: 5000,
  net_amount: 105000,
};
const inward = (b: object, a: object) => ({
  bill_entry_ids: [b],
  bill_assignment_ids: [{ bill_entry_id: "b1", ...a }],
});

describe("billsOfInward", () => {
  it("keeps a fully assigned bill's money whole when its weight was adjusted", () => {
    const [down] = billsOfInward(
      inward({ ...bill, adjustment_weight: -100 }, { assigned_bags: 100, assigned_weight: 900 })
    );
    expect(down.amount).toBe(100000);
    expect(down.net_amount).toBe(105000);
    expect(down.bill_weight).toBe(900);
    const [up] = billsOfInward(
      inward({ ...bill, adjustment_weight: 100 }, { assigned_bags: 100, assigned_weight: 1100 })
    );
    expect(up.amount).toBe(100000);
  });
  it("splits a bill between inwards so the parts add up to the bill", () => {
    const [a] = billsOfInward(inward(bill, { assigned_bags: 60, assigned_weight: 600 }));
    const [b] = billsOfInward(inward(bill, { assigned_bags: 40, assigned_weight: 400 }));
    expect(a.total_bags + b.total_bags).toBe(100);
    expect(a.amount).toBe(60000);
    expect(b.amount).toBe(40000);
    expect(a._fullBill).toBe(bill);
  });
  it("shows an old inward's bill whole", () => {
    expect(billsOfInward({ bill_entry_ids: [bill] })).toEqual([bill]);
    expect(billsOfInward({})).toEqual([]);
  });
});
