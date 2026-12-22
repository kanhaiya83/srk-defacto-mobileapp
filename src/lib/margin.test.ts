import { describe, expect, it } from "vitest";
import { saleMargin, saleValueBeforeGst } from "./margin";

describe("sale margin", () => {
  it("does not count GST as profit", () => {
    const bills = [{ amount_before_gst: 100000, discount: 0, net_amount: 118000 }];
    expect(saleMargin(bills, 100000)).toBe(0);
  });
  it("takes discounts off and adds every bill", () => {
    const bills = [{ amount_before_gst: 60000, discount: 1000 }, { amount_before_gst: 50000 }];
    expect(saleValueBeforeGst(bills)).toBe(109000);
    expect(saleMargin(bills, 100000)).toBe(9000);
  });
  it("has no margin until something is billed", () => {
    expect(saleMargin([], 100000)).toBeNull();
  });
});
