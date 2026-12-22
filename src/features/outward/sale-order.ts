import type { SaleOrder, StockLedgerEntry } from '@/api/operations-api';
import type { MasterLookups } from '@/features/operations/lookups';
import type { StockRow } from '@/features/stock/rows';
import type { Qty } from '@/lib/edit-modes';
import { EM_DASH, formatNumber, refId } from '@/lib/format';
import { istDayOf, todayIST } from '@/lib/ist-date';

type Amount = number | '';

/** One thing the buyer ordered. */
export interface OrderLine {
  key: string;
  commodity_id: string;
  grade_id: string;
  bags: Amount;
  total_weight: Amount;
  rate: Amount;
}

export interface SaleOrderValues {
  date: string;
  delivery_by_date: string;
  vendor_id: string;
  is_completed: boolean;
  lines: OrderLine[];
}

export interface OrderProblem {
  /** The line at fault; without it, the order itself. */
  line?: string;
  key: string;
  message: string;
}

let made = 0;
export const newOrderLine = (line: Partial<OrderLine> = {}): OrderLine => ({
  key: `line-${++made}`,
  commodity_id: '',
  grade_id: '',
  bags: '',
  total_weight: '',
  rate: '',
  ...line,
});

export const orderValues = (order?: SaleOrder): SaleOrderValues => ({
  date: order?.date ? istDayOf(order.date) : todayIST(),
  delivery_by_date: order?.delivery_by_date ? istDayOf(order.delivery_by_date) : '',
  vendor_id: refId(order?.vendor_id),
  is_completed: order?.is_completed ?? false,
  lines: order
    ? order.orders.map((line) =>
        newOrderLine({
          commodity_id: refId(line.commodity_id),
          grade_id: refId(line.grade_id),
          bags: line.bags,
          total_weight: line.total_weight,
          rate: line.rate,
        })
      )
    : [newOrderLine()],
});

/** The first rule an order breaks, or null when it can be saved. */
export function orderProblem(values: SaleOrderValues): OrderProblem | null {
  if (!values.date) return { key: 'date', message: 'Choose the date' };
  if (!values.vendor_id) return { key: 'vendor_id', message: 'Choose the buyer' };
  if (values.lines.length === 0) return { key: 'lines', message: 'Add at least one item' };
  const seen = new Set<string>();
  for (const { key: line, commodity_id, grade_id, bags, total_weight, rate } of values.lines) {
    if (!commodity_id) return { line, key: 'commodity_id', message: 'Choose the commodity' };
    if (!grade_id) return { line, key: 'grade_id', message: 'Choose the grade' };
    if (seen.has(grade_id)) return { line, key: 'grade_id', message: 'This grade is already on the order' };
    seen.add(grade_id);
    if (!(Number(bags) > 0)) return { line, key: 'bags', message: 'Enter the number of bags' };
    if (!(Number(total_weight) > 0)) return { line, key: 'total_weight', message: 'Enter the weight' };
    // Zero is a price; blank is not.
    if (rate === '' || rate < 0) return { line, key: 'rate', message: 'Enter the rate' };
  }
  return null;
}

export const orderPayload = ({ lines, ...header }: SaleOrderValues) => ({
  ...header,
  orders: lines.map(({ commodity_id, grade_id, bags, total_weight, rate }) => ({
    commodity_id,
    grade_id,
    bags: Number(bags),
    total_weight: Number(total_weight),
    rate: Number(rate),
  })),
});

/** Whether the items differ from what is saved. A completed order takes no such change. */
export const itemsChanged = (values: SaleOrderValues, order: SaleOrder) =>
  JSON.stringify(orderPayload(values).orders) !== JSON.stringify(orderPayload(orderValues(order)).orders);

export const orderTotals = (lines: Pick<OrderLine, 'bags' | 'total_weight' | 'rate'>[]) =>
  lines.reduce(
    (sum, { bags, total_weight, rate }) => ({
      bags: sum.bags + (Number(bags) || 0),
      weight: sum.weight + (Number(total_weight) || 0),
      amount: sum.amount + (Number(total_weight) || 0) * (Number(rate) || 0),
    }),
    { bags: 0, weight: 0, amount: 0 }
  );

const named = (names: (string | undefined)[]) => [...new Set(names.filter(Boolean))].join(', ') || EM_DASH;

/** "Zeera, Saunf" from a populated order. */
export const commoditiesOf = (order: SaleOrder) => named(order.orders.map((line) => line.commodity_id?.commodity_name));

export const commodityNames = (record: { commodities?: { commodity_name: string }[] }) =>
  named((record.commodities ?? []).map((commodity) => commodity?.commodity_name));

export const orderStatus = (order: Pick<SaleOrder, 'is_completed'>) =>
  order.is_completed ? { label: 'Completed', tone: 'success' as const } : { label: 'Active', tone: 'info' as const };

export const COMPLETE_NEEDS_OUTWARD = 'At least one outward must be sent before an order can be completed';

/** Closed orders can be reopened; open ones close once something has been sent. */
export const canToggleOrder = (order: SaleOrder) => order.is_completed || Boolean(order.has_outward);

/** An order in a dropdown. */
export function orderOption(order: SaleOrder) {
  const { bags, weight } = orderTotals(order.orders);
  return {
    value: order._id,
    label: [`Order #${order.order_no}`, order.vendor_id?.vendor_name].filter(Boolean).join(' · '),
    description: `${commoditiesOf(order)} · ${formatNumber(bags)} bags · ${formatNumber(Math.round(weight))} kg`,
  };
}

export interface GradeFill {
  id: string;
  name: string;
  /** In stock that is being sent, but not something the buyer ordered. */
  extra: boolean;
  ordered: Qty;
  filled: Qty;
}

const NONE: Qty = { bags: 0, weight: 0 };

/** What was ordered of each grade against what `rows` set aside for it. */
export function gradeFills(
  order: SaleOrder,
  rows: Pick<StockRow, 'ledger' | 'bags' | 'weight'>[],
  entries: Pick<StockLedgerEntry, '_id' | 'grade_id'>[] | undefined,
  lookups: Pick<MasterLookups, 'gradeName'>
): GradeFill[] {
  const grades = new Map<string, GradeFill>();
  const gradeOf = (id: string, extra: boolean) => {
    const grade = grades.get(id) ?? { id, name: lookups.gradeName(id), extra, ordered: NONE, filled: NONE };
    grades.set(id, grade);
    return grade;
  };
  for (const line of order.orders) {
    const grade = gradeOf(refId(line.grade_id), false);
    grade.ordered = { bags: grade.ordered.bags + line.bags, weight: grade.ordered.weight + line.total_weight };
  }
  for (const row of rows) {
    const id = refId(entries?.find((entry) => entry._id === row.ledger)?.grade_id);
    if (!id) continue;
    const grade = gradeOf(id, true);
    grade.filled = { bags: grade.filled.bags + row.bags, weight: grade.filled.weight + row.weight };
  }
  return [...grades.values()];
}
