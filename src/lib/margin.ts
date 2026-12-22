const n = (v: unknown) => Number(v) || 0;

/**
 * What a sale earned: the billed value before GST, less discounts. GST is
 * collected for the government and is not income, and stock cost is kept
 * before GST too, so margin must compare like with like.
 */
export const saleValueBeforeGst = (bills: { amount_before_gst?: number; discount?: number }[]): number =>
  bills.reduce((s, b) => s + n(b.amount_before_gst) - n(b.discount), 0);

/** Null until something is billed: an unbilled dispatch has no margin yet, not a loss. */
export const saleMargin = (
  bills: { amount_before_gst?: number; discount?: number }[],
  costValue: number
): number | null => (bills.length === 0 ? null : saleValueBeforeGst(bills) - costValue);
