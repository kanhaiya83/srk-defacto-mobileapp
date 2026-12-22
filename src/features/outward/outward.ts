import { commodityNames } from './sale-order';
import type { OutwardDispatch, OutwardEntry, OutwardWeighBridgeEntry, PreOutward } from '@/api/operations-api';
import type { MasterLookups } from '@/features/operations/lookups';
import { newRow, overdrawn, type StockRow, type StockSource } from '@/features/stock/rows';
import { EM_DASH, formatNumber, refId, refLabel } from '@/lib/format';
import { fmtISTDay, isDayBefore, istDayOf } from '@/lib/ist-date';

export const outwardRows = (outward: OutwardEntry): StockRow[] =>
  outward.dispatches.map((row) =>
    newRow({
      id: row._id,
      ledger: refId(row.stock_ledger_id),
      bags: Number(row.bags_dispatched) || 0,
      weight: Number(row.dispatched_weight) || 0,
      date: istDayOf(outward.date),
    })
  );

/**
 * Stock held by the whole company group (lot outputs, and transfers or opening
 * stock not given to one company) has no company of its own, so the dispatch
 * must say which of the group's companies sends it.
 */
export const needsCompany = (entry: Pick<StockSource, 'company'> | undefined) => Boolean(entry && !entry.company);

/** What was typed for each row, by its key. */
export type PerRow = Record<string, string>;

export interface OutwardProblem {
  key: 'preoutward_id' | 'date' | 'rows' | `company:${string}`;
  message: string;
}

export interface OutwardDraft {
  preOutward?: Pick<PreOutward, 'date'>;
  date: string;
  rows: StockRow[];
  stock: StockSource[];
  companies: PerRow;
}

/** The first rule an outward breaks, or null when it can be saved. */
export function outwardProblem({ preOutward, date, rows, stock, companies }: OutwardDraft): OutwardProblem | null {
  if (!preOutward) return { key: 'preoutward_id', message: 'Choose a pre-outward' };
  if (preOutward.date && isDayBefore(date, preOutward.date)) {
    return { key: 'date', message: `Cannot be before the pre-outward (${fmtISTDay(istDayOf(preOutward.date))})` };
  }
  if (rows.length === 0) return { key: 'rows', message: 'Add stock to send first' };
  // The weight the last bags must take depends on stock only the server sees, so it checks that.
  const over = overdrawn(rows, stock);
  if (over) return { key: 'rows', message: over };
  for (const row of rows) {
    const entry = stock.find((item) => item.id === row.ledger);
    if (needsCompany(entry) && !companies[row.key]) {
      return { key: `company:${row.key}`, message: `#${entry!.entryNo}: choose the company that sends it` };
    }
  }
  return null;
}

export const dispatchPayload = (
  rows: StockRow[],
  stock: StockSource[],
  companies: PerRow,
  remarks: PerRow = {}
): Omit<OutwardDispatch, '_id' | 'preoutward_id'>[] =>
  rows.map((row) => ({
    stock_ledger_id: row.ledger,
    bags_dispatched: row.bags,
    dispatched_weight: row.weight,
    ...(needsCompany(stock.find((entry) => entry.id === row.ledger)) && { company_id: companies[row.key] }),
    ...(remarks[row.key]?.trim() && { remarks: remarks[row.key].trim() }),
  }));

/** The company that sends a dispatch: the one chosen, or else the stock's own. */
export function dispatchCompany(row: OutwardDispatch, lookups: Pick<MasterLookups, 'companyName'>) {
  const company = row.company_id || row.stock_ledger_id?.company_id;
  if (!company) return EM_DASH;
  return typeof company === 'object' ? refLabel(company, 'company_name') : lookups.companyName(company);
}

export const companiesOf = (outward: OutwardEntry, lookups: Pick<MasterLookups, 'companyName'>) =>
  [...new Set(outward.dispatches.map((row) => dispatchCompany(row, lookups)))]
    .filter((company) => company !== EM_DASH)
    .join(', ') || EM_DASH;

/** The weigh bridge entry of each outward that has one. */
export const trucksByOutward = (entries: OutwardWeighBridgeEntry[] | undefined) =>
  new Map((entries ?? []).filter((entry) => entry.outward_id).map((entry) => [refId(entry.outward_id), entry]));

export const OUTWARD_LOCKED = 'Locked — a weigh bridge entry is linked to this outward';

export const outwardAmount = (outward: OutwardEntry) =>
  outward.dispatches.reduce((sum, row) => sum + (row.dispatched_weight || 0) * (row.rate_per_kg || 0), 0);

const orderIsClosed = (preOutward: PreOutward) => Boolean(preOutward.sale_order_id?.is_completed);

/** Pre-outwards something can still be sent from. */
export const openPreOutwards = (preOutwards: PreOutward[] | undefined) =>
  (preOutwards ?? []).filter((item) => (item.total_bags_remaining ?? 0) > 0 && !orderIsClosed(item));

export const preOutwardOption = (preOutward: PreOutward) => ({
  value: preOutward._id,
  label: `#${preOutward.preout_no} · ${commodityNames(preOutward)}`,
  description: [
    preOutward.sale_order_id?.order_no && `Order #${preOutward.sale_order_id.order_no}`,
    `${formatNumber(preOutward.total_bags_remaining)} bags left`,
  ]
    .filter(Boolean)
    .join(' · '),
});
