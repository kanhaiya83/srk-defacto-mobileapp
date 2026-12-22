/**
 * The four figures shown in the yellow summary strip at the top of
 * operational tables: Total Weight, Avg Weight, Avg Rate and Total Amount.
 *
 * Averages are weighted — avg weight is total weight ÷ total bags and avg rate
 * is total amount ÷ total weight — never a mean of each row's own average,
 * which would let a 2-bag row count as much as a 200-bag one.
 *
 * A figure the table can't support comes back as `null` (shown as "—"):
 * no amount data means no avg rate or total amount, no bags means no avg
 * weight, and a zero denominator never produces Infinity or NaN.
 */
export interface TableSummaryInput {
  /** Total bags across the summarised rows. */
  bags?: number | null;
  /** Total weight in kg. */
  weight?: number | null;
  /** Total amount in ₹. Leave out when the table carries no money. */
  amount?: number | null;
}

export interface TableSummary {
  totalWeight: number | null;
  avgWeight: number | null;
  avgRate: number | null;
  totalAmount: number | null;
}

const num = (v: number | null | undefined): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

export function summarizeTable({ bags, weight, amount }: TableSummaryInput): TableSummary {
  const b = num(bags);
  const w = num(weight);
  const a = num(amount);
  return {
    totalWeight: w,
    avgWeight: w !== null && b !== null && b > 0 ? w / b : null,
    avgRate: a !== null && w !== null && w > 0 ? a / w : null,
    totalAmount: a,
  };
}

const INR_2DP = new Intl.NumberFormat("en-IN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "1,45,092.00" — Indian digit grouping, always two decimals. */
export const fmtSummaryNumber = (n: number) => INR_2DP.format(n);
