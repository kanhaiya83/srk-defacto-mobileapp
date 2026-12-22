import { describe, expect, it } from "vitest";
import { DEFAULT_GST_RATE, gstRateOf } from "./gst";

describe("gstRateOf", () => {
  it("starts a new bill at the default rate", () => {
    expect(gstRateOf(null)).toBe(DEFAULT_GST_RATE);
    expect(gstRateOf({ amount_before_gst: 0 })).toBe(DEFAULT_GST_RATE);
  });
  it("reads the rate back from IGST or a CGST/SGST pair", () => {
    expect(gstRateOf({ amount_before_gst: 100000, igst: 18000 })).toBe(18);
    expect(gstRateOf({ amount_before_gst: 100000, cgst: 6000, sgst: 6000 })).toBe(12);
  });
  it("keeps a zero-rated bill at zero", () => {
    expect(gstRateOf({ amount_before_gst: 5000, cgst: 0, sgst: 0, igst: 0 })).toBe(0);
  });
  it("is not thrown off by tax rounded to paise", () => {
    expect(gstRateOf({ amount_before_gst: 333.33, igst: 16.67 })).toBe(5);
    expect(gstRateOf({ amount_before_gst: 12345.67, cgst: 308.64, sgst: 308.64 })).toBe(5);
  });
  it("keeps an odd rate's tax amount to the paisa", () => {
    const rate = gstRateOf({ amount_before_gst: 900000, igst: 30001.23 });
    expect((900000 * rate) / 100).toBeCloseTo(30001.23, 1);
  });
});
