import type { OutwardEntry, PreOutward, SaleOrder, StockLedgerEntry } from '@/api/operations-api';
import type { MasterLookups } from '@/features/operations/lookups';
import { ledgerSources, newRow, takenByEntry, type StockRow, type StockSource } from '@/features/stock/rows';
import type { Qty } from '@/lib/edit-modes';
import { EM_DASH, formatNumber, refId } from '@/lib/format';
import { istDayOf, todayIST } from '@/lib/ist-date';
import { lotRefOf } from '@/lib/lot-no';

export const preOutwardRows = (preOutward: PreOutward): StockRow[] =>
  (preOutward.allocations ?? []).map((row) =>
    newRow({
      id: row._id,
      ledger: refId(row.stock_ledger_id),
      bags: Number(row.bags_allocated) || 0,
      weight: Number(row.allocated_weight) || 0,
      date: row.date ? istDayOf(row.date) : todayIST(),
    })
  );

/** What outwards have sent of each entry; at least this much has to stay reserved. */
export const sentByEntry = (preOutward: PreOutward): Map<string, Qty> =>
  new Map(
    [
      ...takenByEntry(
        (preOutward.allocations ?? []).map((row) => ({
          ledger: refId(row.stock_ledger_id),
          bags: Number(row.dispatched_bags) || 0,
          weight: (Number(row.allocated_weight) || 0) - (row.remaining_weight ?? (Number(row.allocated_weight) || 0)),
        }))
      ),
    ].filter(([, { bags }]) => bags > 0)
  );

export function preOutwardTotals(preOutward: PreOutward) {
  const rows = preOutward.allocations ?? [];
  const allocated = preOutward.total_bags_allocated ?? rows.reduce((sum, row) => sum + row.bags_allocated, 0);
  const sent = preOutward.total_bags_dispatched ?? 0;
  return {
    allocated,
    sent,
    left: preOutward.total_bags_remaining ?? allocated - sent,
    weight: rows.reduce((sum, row) => sum + (Number(row.allocated_weight) || 0), 0),
    amount: rows.reduce((sum, row) => sum + (Number(row.allocated_weight) || 0) * (row.rate_per_kg || 0), 0),
  };
}

export const preOutwardStatus = (preOutward: PreOutward) => {
  const { left } = preOutwardTotals(preOutward);
  return left > 0
    ? { label: `${formatNumber(left)} bags to send`, tone: 'warning' as const }
    : { label: 'All sent', tone: 'success' as const };
};

/** The stock of a pre-outward, one entry each, with what is still to be sent plus what `own` already sends. */
export function preOutwardSources(
  preOutward: PreOutward | undefined,
  lookups: MasterLookups,
  own: Map<string, Qty> = new Map()
): StockSource[] {
  const sources = new Map<string, StockSource>();
  for (const row of preOutward?.allocations ?? []) {
    const id = refId(row.stock_ledger_id);
    const bags = Number(row.bags_allocated) || 0;
    const weight = Number(row.allocated_weight) || 0;
    const left = { bags: row.remaining_bags ?? bags, weight: row.remaining_weight ?? weight };
    const known = sources.get(id);
    if (known) {
      known.original += bags;
      known.left = { bags: known.left.bags + left.bags, weight: known.left.weight + left.weight };
      continue;
    }
    const ledger = row.stock_ledger_id as StockLedgerEntry | string;
    const [entry] = ledger && typeof ledger === 'object' ? ledgerSources([ledger], lookups) : [];
    const held = own.get(id) ?? { bags: 0, weight: 0 };
    sources.set(id, {
      ...entry,
      id,
      entryNo: entry?.entryNo ?? row.entry_no ?? EM_DASH,
      lotRef: lotRefOf(ledger),
      source: row.source_type,
      grade: entry?.grade ?? EM_DASH,
      original: bags,
      left: { bags: left.bags + held.bags, weight: left.weight + held.weight },
      rate: row.rate_per_kg ?? 0,
      weightPerBag: row.effective_weight_per_bag ?? 0,
    });
  }
  return [...sources.values()];
}

/** The pre-outward an outward takes its stock from. There is only ever one. */
export const preOutwardIdOf = (outward: Pick<OutwardEntry, 'dispatches'>) =>
  refId(outward.dispatches[0]?.preoutward_id);

/** Stock that can go to an order: of its commodities, held by the company group. */
export function stockFor(entries: StockLedgerEntry[] | undefined, order: SaleOrder | undefined, groupId: string) {
  const commodities = new Set(order?.orders.map((line) => refId(line.commodity_id)));
  return (entries ?? []).filter(
    (entry) => refId(entry.company_group_id) === groupId && commodities.has(refId(entry.commodity_id))
  );
}
