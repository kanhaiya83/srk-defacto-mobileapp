import { computeBill, isValidEwayNumber } from './bill-maths';
import type { BillEntry } from '@/api/operations-api';
import { DEFAULT_GST_RATE, gstRateOf } from '@/lib/gst';
import { istDayOf, todayIST } from '@/lib/ist-date';

type Amount = number | '';

const AMOUNTS = [
  'total_bags',
  'bill_weight',
  'amount',
  'other_exp1',
  'other_exp2',
  'other_exp3',
  'adhat_exp',
  'dalali',
  'kkc',
  'mandi_tax',
  'labour_exp',
  'transport_amount',
  'discount',
  'adjustment_amount',
  'adjustment_bags',
  'adjustment_weight',
] as const;
type AmountKey = (typeof AMOUNTS)[number];

const TEXTS = [
  'bill_no',
  'eway_no',
  'company_id',
  'party_id',
  'agent_id',
  'grade_id',
  'commodity_id',
  'baradana_type_id',
  'freight_type_id',
  'remarks',
] as const;
type TextKey = (typeof TEXTS)[number];

export type BillValues = Record<AmountKey, Amount> & Record<TextKey, string> & { bill_date: string; tax_rate: Amount };

/** What the form starts with: the bill being edited, or a blank one for the GRN's first grade. */
export const billValues = (
  bill: BillEntry | undefined,
  first?: { commodity_id: string; grade_id: string }
): BillValues => {
  const amounts = Object.fromEntries(AMOUNTS.map((key) => [key, bill?.[key] || '']));
  const texts = Object.fromEntries(TEXTS.map((key) => [key, bill?.[key] ?? '']));
  return {
    ...(amounts as Record<AmountKey, Amount>),
    ...(texts as Record<TextKey, string>),
    ...(!bill && first && { commodity_id: first.commodity_id, grade_id: first.grade_id }),
    bill_date: bill?.bill_date ? istDayOf(bill.bill_date as unknown as string) : todayIST(),
    tax_rate: bill ? gstRateOf(bill) : DEFAULT_GST_RATE,
  };
};

const numbersOf = (values: BillValues) =>
  Object.fromEntries(AMOUNTS.map((key) => [key, Number(values[key]) || 0])) as Record<AmountKey, number>;

/** The figures worked out from what was entered. */
export const billTotals = (values: BillValues, party?: { state?: string | null }) =>
  computeBill(numbersOf(values), {
    taxRatePercent: Number(values.tax_rate) || 0,
    partyState: party?.state,
    hasParty: Boolean(party),
  });

export interface BillProblem {
  key: keyof BillValues;
  message: string;
}

/** The first rule a bill breaks, or null when it can be saved. */
export function billProblem(values: BillValues, bagsLeft: number): BillProblem | null {
  const bags = Number(values.total_bags) || 0;
  const adjusted = (key: 'bags' | 'weight') =>
    (Number(values[key === 'bags' ? 'total_bags' : 'bill_weight']) || 0) + (Number(values[`adjustment_${key}`]) || 0);
  if (!values.bill_no.trim()) return { key: 'bill_no', message: 'Enter the bill number' };
  if (!isValidEwayNumber(values.eway_no)) return { key: 'eway_no', message: 'An e-way number has exactly 12 digits' };
  if (!values.company_id) return { key: 'company_id', message: 'Choose the company' };
  if (!values.party_id) return { key: 'party_id', message: 'Choose the party' };
  if (!values.grade_id) return { key: 'grade_id', message: 'Choose the grade' };
  if (bags <= 0) return { key: 'total_bags', message: 'Enter the number of bags' };
  if (bags > bagsLeft) {
    return { key: 'total_bags', message: `Only ${Math.max(0, bagsLeft)} bags of this grade are left to bill` };
  }
  if (adjusted('bags') <= 0) return { key: 'adjustment_bags', message: 'The adjustment leaves no bags on this bill' };
  if (adjusted('weight') < 0) {
    return { key: 'adjustment_weight', message: 'The adjustment takes off more than the bill weight' };
  }
  return null;
}

/** All that may still change on a bill whose goods are in stock; none of it feeds stock. */
export const paperworkOf = ({ bill_no, bill_date, eway_no, agent_id, remarks }: BillValues) => ({
  bill_no: bill_no.trim(),
  bill_date: bill_date as unknown as Date,
  eway_no,
  agent_id,
  remarks,
});

/** The whole bill as the server takes it. */
export function billPayload(
  values: BillValues,
  party: { state?: string | null } | undefined,
  record: { grn_id: string; bill_number: number }
): Omit<BillEntry, '_id'> {
  return {
    ...record,
    ...(Object.fromEntries(TEXTS.map((key) => [key, values[key]])) as Record<TextKey, string>),
    ...numbersOf(values),
    ...billTotals(values, party),
    ...paperworkOf(values),
  };
}
