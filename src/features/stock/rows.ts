import type { PreLot, StockLedgerEntry } from '@/api/operations-api';
import type { MasterLookups } from '@/features/operations/lookups';
import { liveWeightPerBag, weightForBags } from '@/lib/bag-weight';
import { rowFloors, type Qty, type QtyRow } from '@/lib/edit-modes';
import { EM_DASH, formatNumber, refId } from '@/lib/format';
import { fmtISTDay, isDayBefore, istDayOf, todayIST } from '@/lib/ist-date';
import { lotRefOf } from '@/lib/lot-no';

/**
 * Bags taken from one stock entry: a pre-lot's allocation, a lot's input.
 * Everything that moves stock is a list of these.
 */
export interface StockRow extends QtyRow {
  /** Tells rows apart on screen, also before they have an id. */
  key: string;
  /** IST day. */
  date: string;
}

/** A stock entry bags can be taken from. */
export interface StockSource {
  id: string;
  entryNo: string;
  lotRef?: string;
  /** Where it came from: INWARD, LOT_OUTPUT… */
  source?: string;
  commodityId?: string;
  gradeId?: string;
  grade: string;
  company?: string;
  place?: string;
  locationId?: string;
  /** Bags it started with. */
  original: number;
  /** What can still be taken. */
  left: Qty;
  rate: number;
  weightPerBag: number;
  createdAt?: string;
}

const NONE: Qty = { bags: 0, weight: 0 };
const kg = (weight: number) => `${formatNumber(weight)} kg`;

let made = 0;
export const newRow = (row: Omit<StockRow, 'key'>): StockRow => ({ ...row, key: row.id ?? `new-${++made}` });

export function totalOf(rows: Qty[]): Qty {
  return rows.reduce((sum, row) => ({ bags: sum.bags + row.bags, weight: sum.weight + row.weight }), NONE);
}

export function takenByEntry(rows: Pick<StockRow, 'ledger' | 'bags' | 'weight'>[]): Map<string, Qty> {
  const taken = new Map<string, Qty>();
  for (const row of rows) taken.set(row.ledger, totalOf([taken.get(row.ledger) ?? NONE, row]));
  return taken;
}

/** The stock with what `rows` take from it held back. */
export function without(stock: StockSource[], rows: StockRow[]): StockSource[] {
  const taken = takenByEntry(rows);
  return stock.map((entry) => {
    const { bags, weight } = taken.get(entry.id) ?? NONE;
    return {
      ...entry,
      left: { bags: Math.max(entry.left.bags - bags, 0), weight: Math.max(entry.left.weight - weight, 0) },
    };
  });
}

/** Rupees the rows are worth at the rate of the stock they come from. */
export const valueOf = (rows: StockRow[], stock: StockSource[]) =>
  rows.reduce((sum, row) => sum + row.weight * (stock.find((entry) => entry.id === row.ledger)?.rate ?? 0), 0);

/** Stock entries to pick from. `own` is what the record being edited already holds of each. */
export function ledgerSources(
  entries: StockLedgerEntry[] | undefined,
  lookups: MasterLookups,
  own: Map<string, Qty> = new Map()
): StockSource[] {
  return (entries ?? []).map((entry) => {
    const held = own.get(entry._id) ?? NONE;
    const locationId = refId(entry.location_id);
    const row = lookups.subLocationName(locationId, entry.sub_location_id);
    return {
      id: entry._id,
      entryNo: entry.entry_no,
      lotRef: entry.lot_ref,
      source: entry.source_type,
      commodityId: refId(entry.commodity_id),
      gradeId: refId(entry.grade_id),
      grade: entry.grade_id?.grade_name ?? lookups.gradeName(refId(entry.grade_id)),
      company: entry.company_id?.company_name ?? (entry.company_id ? lookups.companyName(entry.company_id) : undefined),
      locationId,
      place: [entry.location_id?.location_name ?? lookups.locationName(locationId), row !== EM_DASH && row]
        .filter(Boolean)
        .join(' / '),
      original: entry.original_bags,
      left: { bags: entry.available_bags + held.bags, weight: entry.available_weight + held.weight },
      rate: entry.rate_per_kg || 0,
      weightPerBag: entry.weight_per_bag || 0,
      createdAt: entry.createdAt,
    };
  });
}

/** A pre-lot's stock, one entry each, with what no lot has taken yet plus what this lot already holds (`own`). */
export function preLotSources(
  preLot: PreLot | undefined,
  lookups: MasterLookups,
  own: Map<string, Qty> = new Map()
): StockSource[] {
  const allocated = takenByEntry(
    (preLot?.allocations ?? []).map((row) => ({
      ledger: refId(row.stock_ledger_id),
      bags: Number(row.bags_allocated) || 0,
      weight: Number(row.allocated_weight) || 0,
    }))
  );
  return [...allocated].map(([id, total]) => {
    // The server repeats an entry's figures on each of its rows.
    const row = preLot!.allocations.find((item) => refId(item.stock_ledger_id) === id)!;
    const ledger = row.stock_ledger_id as unknown as StockLedgerEntry | string;
    const [source] = typeof ledger === 'object' ? ledgerSources([ledger], lookups) : [];
    const held = own.get(id) ?? NONE;
    return {
      ...source,
      id,
      entryNo: source?.entryNo ?? row.entry_no ?? EM_DASH,
      lotRef: lotRefOf(ledger),
      source: row.source_type,
      grade: source?.grade ?? EM_DASH,
      original: total.bags,
      left: {
        bags: Math.max((row.remaining_for_lots ?? total.bags) + held.bags, 0),
        weight: Math.max((row.remaining_weight_for_lots ?? total.weight) + held.weight, 0),
      },
      rate: row.inward_rate ?? 0,
      weightPerBag: total.bags > 0 ? total.weight / total.bags : 0,
    };
  });
}

export const preLotRows = (preLot: PreLot): StockRow[] =>
  (preLot.allocations ?? []).map((row) =>
    newRow({
      id: row._id,
      ledger: refId(row.stock_ledger_id),
      bags: Number(row.bags_allocated) || 0,
      weight: Number(row.allocated_weight) || 0,
      date: row.date ? istDayOf(row.date) : todayIST(),
    })
  );

/** What lots have used of each entry of a pre-lot. */
export function usedByLots(preLot: PreLot): Map<string, Qty> {
  const used = new Map<string, Qty>();
  for (const row of preLot.allocations ?? []) {
    const bags = Number(row.consumed_by_lots) || 0;
    if (bags > 0) {
      used.set(refId(row.stock_ledger_id), { bags, weight: Number(row.consumed_weight_by_lots) || 0 });
    }
  }
  return used;
}

/** The least a saved row may be cut to, given what has been used of its entry. */
export const floorOf = (row: StockRow, rows: StockRow[], used: Map<string, Qty>): Qty =>
  rowFloors(rows, used).get(row) ?? NONE;

export interface Quantity {
  bags: number | '';
  weight: number | '';
  date: string;
}

export interface QuantityLimits {
  max: Qty;
  /** What has to stay, and why. */
  min?: Qty & { reason: string };
  /** The first day allowed, and what it belongs to: "Pre-Lot 4". */
  from?: { day: string; of: string };
}

export type QuantityProblem = { field: keyof Quantity; message: string };

/** What is wrong with a quantity someone wants to take, if anything. */
export function quantityProblem(quantity: Quantity, { max, min, from }: QuantityLimits): QuantityProblem | null {
  const bags = Number(quantity.bags) || 0;
  const weight = Number(quantity.weight) || 0;
  if (bags <= 0) return { field: 'bags', message: 'Enter the number of bags' };
  if (bags > max.bags) return { field: 'bags', message: `Only ${formatNumber(max.bags)} bags are left` };
  if (min && bags < min.bags) return { field: 'bags', message: `${min.reason}: keep at least ${min.bags} bags` };
  if (quantity.weight === '') return { field: 'weight', message: 'Enter the weight' };
  if (weight > max.weight + 0.01) return { field: 'weight', message: `Only ${kg(max.weight)} is left` };
  if (min && weight < min.weight - 0.01) {
    return { field: 'weight', message: `${min.reason}: keep at least ${kg(min.weight)}` };
  }
  if (!quantity.date) return { field: 'date', message: 'Choose a date' };
  if (from && isDayBefore(quantity.date, from.day)) {
    return { field: 'date', message: `Cannot be before ${from.of} (${fmtISTDay(from.day)})` };
  }
  return null;
}

/** The weight for a number of bags: at the row's own average, or that of the stock left. */
export function suggestWeight(bags: number, left: Qty, perBag?: number): number {
  return weightForBags(bags, perBag ?? liveWeightPerBag(left), left);
}

/** Rows that take more of an entry than there is, worded for a message. */
export function overdrawn(rows: StockRow[], stock: StockSource[]): string | null {
  for (const [ledger, { bags, weight }] of takenByEntry(rows)) {
    const entry = stock.find((item) => item.id === ledger);
    if (!entry) continue;
    if (bags > entry.left.bags) {
      return `Entry #${entry.entryNo}: only ${formatNumber(entry.left.bags)} bags available, ${formatNumber(bags)} asked for`;
    }
    if (weight > entry.left.weight + 0.01) {
      return `Entry #${entry.entryNo}: only ${kg(entry.left.weight)} available, ${kg(weight)} asked for`;
    }
  }
  return null;
}

/**
 * Why the server would refuse this quantity. Weight moves with its bags: what
 * is taken may leave neither bags without weight nor weight without bags.
 */
export function weightProblem({ entryNo, left }: Pick<StockSource, 'entryNo' | 'left'>, { bags, weight }: Qty) {
  if (bags === left.bags) {
    return Math.abs(weight - left.weight) > 0.01
      ? `#${entryNo}: all ${bags} bags left must take all ${kg(left.weight)} left with them`
      : null;
  }
  if (left.weight <= 0.01) return null;
  if (!(weight > 0)) return `#${entryNo}: enter a weight above 0`;
  if (weight >= left.weight - 0.01) {
    return `#${entryNo}: ${kg(weight)} is all the weight left, but ${left.bags - bags} bags would stay with none`;
  }
  return null;
}

/** The first thing wrong with what `rows` take of the stock. Entries still as `saved` are not checked for weight. */
export function takeProblem(rows: StockRow[], stock: StockSource[], saved: StockRow[] = []): string | null {
  const over = overdrawn(rows, stock);
  if (over) return over;
  const before = takenByEntry(saved);
  for (const [ledger, taken] of takenByEntry(rows)) {
    const entry = stock.find((item) => item.id === ledger);
    const was = before.get(ledger);
    if (!entry || (was?.bags === taken.bags && Math.abs(was.weight - taken.weight) < 0.005)) continue;
    const problem = weightProblem(entry, taken);
    if (problem) return problem;
  }
  return null;
}
