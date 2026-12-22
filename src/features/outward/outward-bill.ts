import type { OutwardBillEntry, OutwardBillEntryInput, OutwardEntry } from '@/api/operations-api';
import { computeBill, isValidEwayNumber } from '@/features/operations/bill-maths';
import { formatNumber, refId } from '@/lib/format';
import { DEFAULT_GST_RATE, gstRateOf } from '@/lib/gst';
import { istDayOf, todayIST } from '@/lib/ist-date';

type Amount = number | '';

export const OUTWARD_EXPENSES = [
  ['other_exp1', 'Other expense 1'],
  ['other_exp2', 'Other expense 2'],
  ['other_exp3', 'Other expense 3'],
  ['dalali', 'Dalali / brokerage'],
  ['labour_exp', 'Labour'],
  ['transport_amount', 'Transport'],
] as const satisfies [keyof OutwardBillEntry, string][];

const AMOUNTS = [
  'total_bags',
  'bill_weight',
  'rate',
  'other_exp1',
  'other_exp2',
  'other_exp3',
  'dalali',
  'labour_exp',
  'transport_amount',
  'discount',
] as const;
type AmountKey = (typeof AMOUNTS)[number];

export type OutwardBillValues = Record<AmountKey, Amount> & {
  company_id: string;
  party_id: string;
  bill_no: string;
  bill_date: string;
  eway_no: string;
  freight_type_id: string;
  remarks: string;
  tax_rate: Amount;
};

type Quantities = Pick<OutwardBillEntry, '_id' | 'total_bags' | 'bill_weight'>;

/** What the truck carried that is on none of the other bills. */
export function leftToBill(outward: OutwardEntry, bills: Quantities[] | undefined, self?: string) {
  const others = (bills ?? []).filter((bill) => bill._id !== self);
  const sum = (key: 'total_bags' | 'bill_weight') => others.reduce((total, bill) => total + (bill[key] || 0), 0);
  return {
    bags: Math.max((outward.total_bags ?? 0) - sum('total_bags'), 0),
    weight: Math.max(Number(((outward.total_weight ?? 0) - sum('bill_weight')).toFixed(2)), 0),
    billed: sum('total_bags'),
  };
}

/** What the form starts with: the bill being edited, or one for all that is left to bill. */
export function outwardBillValues(
  outward: OutwardEntry,
  bill?: OutwardBillEntry,
  bills?: OutwardBillEntry[]
): OutwardBillValues {
  const amounts = Object.fromEntries(AMOUNTS.map((key) => [key, bill?.[key] || ''])) as Record<AmountKey, Amount>;
  const left = leftToBill(outward, bills);
  return {
    ...amounts,
    ...(!bill && { total_bags: left.bags || '', bill_weight: left.weight || '' }),
    company_id: refId(bill?.company_id),
    party_id: refId(bill ? bill.party_id : outward.vendor_id),
    bill_no: bill?.bill_no ?? '',
    bill_date: bill ? (bill.bill_date ? istDayOf(bill.bill_date) : '') : todayIST(),
    eway_no: bill?.eway_no ?? '',
    freight_type_id: bill?.freight_type_id ?? '',
    remarks: bill?.remarks ?? '',
    tax_rate: bill ? gstRateOf(bill) : DEFAULT_GST_RATE,
  };
}

/** The figures worked out from what was entered: weight × rate, expenses, GST, discount. */
export function outwardBillTotals(values: OutwardBillValues, party?: { state?: string | null }) {
  const numbers = Object.fromEntries(AMOUNTS.map((key) => [key, Number(values[key]) || 0])) as Record<
    AmountKey,
    number
  >;
  const amount = numbers.bill_weight * numbers.rate;
  const totals = computeBill(
    { ...numbers, amount },
    { taxRatePercent: Number(values.tax_rate) || 0, partyState: party?.state, hasParty: Boolean(party) }
  );
  return { ...numbers, ...totals, rate: numbers.rate, amount };
}

export interface OutwardBillProblem {
  key: keyof OutwardBillValues;
  message: string;
}

/** The first rule a bill breaks, or null when it can be saved. */
export function outwardBillProblem(values: OutwardBillValues, bagsLeft: number): OutwardBillProblem | null {
  if (!values.bill_no.trim()) return { key: 'bill_no', message: 'Enter the bill number' };
  if (!isValidEwayNumber(values.eway_no)) return { key: 'eway_no', message: 'An e-way number has exactly 12 digits' };
  if (!values.company_id) return { key: 'company_id', message: 'Choose the company' };
  if (!values.party_id) return { key: 'party_id', message: 'Choose the party' };
  if (Number(values.total_bags) > bagsLeft) {
    return { key: 'total_bags', message: `Only ${formatNumber(bagsLeft)} bags of this outward are left to bill` };
  }
  if (!(Number(values.bill_weight) > 0)) return { key: 'bill_weight', message: 'Enter the bill weight' };
  return null;
}

/** The whole bill as the server takes it. */
export function outwardBillPayload(
  { tax_rate, ...values }: OutwardBillValues,
  party: { state?: string | null } | undefined,
  outwardId: string
): OutwardBillEntryInput {
  void tax_rate;
  return {
    ...values,
    ...outwardBillTotals({ ...values, tax_rate }, party),
    bill_no: values.bill_no.trim(),
    // Null, because an absent date would leave the saved one in place.
    bill_date: (values.bill_date || null) as string | undefined,
    outward_id: outwardId,
  };
}

export const billSums = (bills: OutwardBillEntry[]) =>
  bills.reduce(
    (sum, bill) => ({
      bags: sum.bags + (bill.total_bags || 0),
      weight: sum.weight + (bill.bill_weight || 0),
      amount: sum.amount + (bill.amount || 0),
      net: sum.net + (bill.net_amount || 0),
    }),
    { bags: 0, weight: 0, amount: 0, net: 0 }
  );
