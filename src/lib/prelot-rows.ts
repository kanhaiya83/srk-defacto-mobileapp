/**
 * Per-row consumption for a pre-lot's allocation rows.
 *
 * Lots consume a pre-lot by stock entry, not by allocation row, so the server
 * reports `consumed_by_lots` as the total for the entry and repeats it on every
 * row of that entry. Shown as is, two rows of 5 and 10 bags both read
 * "Remaining 15". Here the entry's consumption is spread over its rows oldest
 * first, so each row shows its own share and the rows add up to the entry.
 */
export interface AllocationRowLike {
  stock_ledger_id: unknown;
  bags_allocated: number;
  allocated_weight?: number;
  date?: string | null;
  consumed_by_lots?: number;
  consumed_weight_by_lots?: number;
}

export interface RowConsumption {
  consumedBags: number;
  remainingBags: number;
  consumedWeight: number;
  remainingWeight: number;
}

const ledgerKey = (v: unknown): string =>
  typeof v === "object" && v !== null ? String((v as { _id?: unknown })._id ?? "") : String(v ?? "");

export function splitConsumptionByRow<T extends AllocationRowLike>(rows: T[]): Map<T, RowConsumption> {
  const byLedger = new Map<string, T[]>();
  for (const r of rows) {
    const k = ledgerKey(r.stock_ledger_id);
    byLedger.set(k, [...(byLedger.get(k) ?? []), r]);
  }
  const out = new Map<T, RowConsumption>();
  for (const group of byLedger.values()) {
    // The server repeats the entry total on each row; take it once.
    let bagsLeft = Math.max(...group.map((r) => Number(r.consumed_by_lots) || 0), 0);
    let weightLeft = Math.max(...group.map((r) => Number(r.consumed_weight_by_lots) || 0), 0);
    const ordered = group
      .map((r, i) => ({ r, i }))
      .sort((a, b) => String(a.r.date ?? "").localeCompare(String(b.r.date ?? "")) || a.i - b.i);
    ordered.forEach(({ r }, idx) => {
      const bags = Number(r.bags_allocated) || 0;
      const weight = Number(r.allocated_weight) || 0;
      const last = idx === ordered.length - 1;
      // Anything past the rows' own size lands on the last row rather than vanishing.
      const cb = last ? bagsLeft : Math.min(bags, bagsLeft);
      const cw = last ? weightLeft : Math.min(weight, weightLeft);
      bagsLeft -= cb;
      weightLeft -= cw;
      out.set(r, { consumedBags: cb, remainingBags: bags - cb, consumedWeight: cw, remainingWeight: weight - cw });
    });
  }
  return out;
}
