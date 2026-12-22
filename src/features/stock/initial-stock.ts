import type { InitialStockEntry, InitialStockLine, OriginSource } from '@/api/operations-api';
import { formatNumber, refId, today } from '@/lib/format';
import { istDayOf } from '@/lib/ist-date';
import { defaultIdFrom, type MasterFlags } from '@/lib/master-flags';

export const LOT_REF_MAX = 60;
export const REMARKS_MAX = 1000;

export const ORIGINS: { value: OriginSource; label: string }[] = [
  { value: 'INWARD', label: 'Inward' },
  { value: 'LOT_OUTPUT', label: 'Lot output' },
  { value: 'OTHER', label: 'Other' },
];

/** What later steps have taken from a line's stock entry, by any route. */
export function usedOfLine({ stock_ledger_id: ledger }: Pick<InitialStockLine, 'stock_ledger_id'>) {
  const counts = (ledger && typeof ledger === 'object' ? ledger : {}) as Record<string, number | undefined>;
  const sum = (unit: 'bags' | 'weight') =>
    ['allocated', 'outward_allocated', 'consumed', 'outward', 'transferred'].reduce(
      (total, step) => total + (Number(counts[`${step}_${unit}`]) || 0),
      0
    );
  return { bags: sum('bags'), weight: sum('weight') };
}

export const totalsOf = (entry: Pick<InitialStockEntry, 'lines'>) =>
  (entry.lines ?? []).reduce(
    (total, line) => ({
      bags: total.bags + (Number(line.bags) || 0),
      used: total.used + usedOfLine(line).bags,
      weight: total.weight + (Number(line.weight) || 0),
      amount: total.amount + (Number(line.amount) || 0),
    }),
    { bags: 0, used: 0, weight: 0, amount: 0 }
  );

export const stockNo = (entry: Pick<InitialStockEntry, 'stock_no'>) => `IS-${entry.stock_no}`;
export const lineNo = (entry: Pick<InitialStockEntry, 'stock_no'>, line: Pick<InitialStockLine, 'line_no'>) =>
  `${stockNo(entry)}-${line.line_no}`;
/** Names the entry on its memos. */
export const entryTitle = (entry: Pick<InitialStockEntry, 'stock_no' | 'lot_ref'>) =>
  `${stockNo(entry)} · Lot ${entry.lot_ref}`;

/** The grades of an entry, each once, to keep memos under. */
export const gradesOf = (entry: Pick<InitialStockEntry, 'lines'>, nameOf: (id: string) => string) =>
  [...new Set((entry.lines ?? []).map((line) => refId(line.grade_id)))].map((id) => ({ id, name: nameOf(id) }));

export interface LineValues {
  /** The saved line's id, or one of its own while the form is open. */
  key: string;
  _id?: string;
  grade_id: string;
  /** Chosen to narrow the configurations; only the configuration is saved. */
  bagType: string;
  bag_type_id: string;
  bags: number | '';
  weight: number | '';
  amount: number | '';
  remarks: string;
}

let counter = 0;
export const newLine = (): LineValues => ({
  key: `line-${(counter += 1)}`,
  grade_id: '',
  bagType: '',
  bag_type_id: '',
  bags: '',
  weight: '',
  amount: '',
  remarks: '',
});

type Entry = MasterFlags & { _id: string };
interface Masters {
  grades: (Entry & { commodity_id: string })[];
  bagTypes: Entry[];
  bagTypeConfigs: (Entry & { bag_type_id: string })[];
}

export const valuesFrom = (entry?: InitialStockEntry) => ({
  lot_ref: entry?.lot_ref ?? '',
  date: entry?.date ? istDayOf(entry.date) : today(),
  source: (entry?.source ?? '') as OriginSource | '',
  company_group_id: refId(entry?.company_group_id),
  company_id: refId(entry?.company_id),
  commodity_id: refId(entry?.commodity_id),
  location_id: refId(entry?.location_id),
  sub_location_id: entry?.sub_location_id ?? '',
  remarks: entry?.remarks ?? '',
  lines: entry
    ? entry.lines.map((line): LineValues => ({
        key: line._id,
        _id: line._id,
        grade_id: refId(line.grade_id),
        bagType: refId(line.bag_type_id?.bag_type_id),
        bag_type_id: refId(line.bag_type_id),
        bags: line.bags,
        weight: line.weight,
        amount: line.amount,
        remarks: line.remarks ?? '',
      }))
    : [newLine()],
});

export type InitialStockValues = ReturnType<typeof valuesFrom>;

/**
 * Fills the empty fields of new lines with the masters' defaults. Returns the
 * same list when there is nothing to fill.
 */
export function withDefaults(lines: LineValues[], commodityId: string, masters: Masters): LineValues[] {
  let changed = false;
  const next = lines.map((line) => {
    if (line._id) return line;
    const bagType = line.bagType || defaultIdFrom(masters.bagTypes) || '';
    const grade_id =
      line.grade_id ||
      (commodityId && defaultIdFrom(masters.grades.filter((grade) => grade.commodity_id === commodityId))) ||
      '';
    const bag_type_id =
      line.bag_type_id ||
      (bagType && defaultIdFrom(masters.bagTypeConfigs.filter((config) => config.bag_type_id === bagType))) ||
      '';
    if (grade_id === line.grade_id && bagType === line.bagType && bag_type_id === line.bag_type_id) return line;
    changed = true;
    return { ...line, grade_id, bagType, bag_type_id };
  });
  return changed ? next : lines;
}

export interface StockProblem {
  key: keyof InitialStockValues | keyof LineValues;
  /** The line it is about. */
  line?: string;
  message: string;
}

const HEADER: [keyof InitialStockValues, string][] = [
  ['lot_ref', 'Enter the lot number'],
  ['date', 'Pick a date'],
  ['source', 'Select where this stock came from'],
  ['company_group_id', 'Select a company group'],
  ['company_id', 'Select a company'],
  ['commodity_id', 'Select a commodity'],
  ['location_id', 'Select a warehouse'],
  ['sub_location_id', 'Select a sub-location'],
];

/** The first thing to put right before saving. `saved` holds the lines already on the entry. */
export function stockProblem(form: InitialStockValues, saved: InitialStockLine[] = []): StockProblem | null {
  for (const [key, message] of HEADER) if (!String(form[key]).trim()) return { key, message };
  if (form.lines.length === 0) return { key: 'lines', message: 'Add at least one grade' };

  for (const [index, line] of form.lines.entries()) {
    const about = (key: keyof LineValues, message: string): StockProblem => ({ key, message, line: line.key });
    if (!line.grade_id) return about('grade_id', 'Select a grade');
    if (!line.bag_type_id) return about('bag_type_id', 'Select a bag configuration');
    if (!(Number(line.bags) >= 1)) return about('bags', 'Enter at least 1 bag');
    if (line.weight === '') return about('weight', 'Enter the weight');
    if (line.amount === '') return about('amount', 'Enter the amount, or 0');
    const same = form.lines.findIndex(
      (other) => other.grade_id === line.grade_id && other.bag_type_id === line.bag_type_id
    );
    if (same < index) return about('bag_type_id', `Same grade and bags as grade ${same + 1}`);

    const before = saved.find((item) => item._id === line._id);
    const used = before && usedOfLine(before);
    if (used && Number(line.bags) < used.bags) return about('bags', `${formatNumber(used.bags)} bags are already used`);
    if (used && Number(line.weight) < used.weight - 0.01) {
      return about('weight', `${formatNumber(used.weight)} kg is already used`);
    }
  }
  return null;
}
