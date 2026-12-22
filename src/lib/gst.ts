/** GST rate a new bill starts with. */
export const DEFAULT_GST_RATE = 5;

interface TaxedBill {
  amount_before_gst?: number;
  cgst?: number;
  sgst?: number;
  igst?: number;
}

const n = (v: unknown) => Number(v) || 0;

/**
 * The GST rate a saved bill was made with. The bill stores only the tax
 * amounts, so the rate is worked back from them; opening an 18% bill must show
 * 18%, or saving any small correction would re-tax it at the default rate.
 */
export const gstRateOf = (bill: TaxedBill | null | undefined): number => {
  if (!bill) return DEFAULT_GST_RATE;
  const before = n(bill.amount_before_gst);
  if (before <= 0) return DEFAULT_GST_RATE;
  const rate = ((n(bill.cgst) + n(bill.sgst) + n(bill.igst)) / before) * 100;
  // Tax saved in paise gives 4.99998%: snap to the two decimals a rate can have.
  const snapped = Number(rate.toFixed(2));
  const paiseError = Math.abs((before * snapped) / 100 - (before * rate) / 100);
  return paiseError <= 0.02 ? snapped : Number(rate.toFixed(6));
};
