import type { Lot, LotOutput } from '@/api/operations-api';
import type { ScopeGrade } from '@/features/memos/scopes';
import { formatNumber, refId, today } from '@/lib/format';
import { fmtISTDay, isDayBefore, istDayOf } from '@/lib/ist-date';

/**
 * A lot's outputs as the server has them, with plain ids. Each keeps its
 * `_id`: that ties an output to its own stock, so changing one output can
 * never touch another's.
 */
export const outputsOf = (lot: Lot): LotOutput[] =>
  (lot.outputs ?? []).map((output) => ({
    _id: output._id,
    grade_id: refId(output.grade_id),
    bag_type_id: refId(output.bag_type_id),
    bags: output.bags,
    avg_weight_per_bag: output.avg_weight_per_bag,
    total_amount: output.total_amount,
    location_id: refId(output.location_id),
    sub_location_id: output.sub_location_id,
    date: output.date ? istDayOf(output.date) : today(),
  }));

export const weightOf = (output: Pick<LotOutput, 'bags' | 'avg_weight_per_bag'>) =>
  (Number(output.bags) || 0) * (Number(output.avg_weight_per_bag) || 0);

export interface GradeTotal {
  gradeId: string;
  batches: number;
  bags: number;
  weight: number;
  amount: number;
}

export function totalsByGrade(outputs: LotOutput[]): GradeTotal[] {
  const totals = new Map<string, GradeTotal>();
  for (const output of outputs) {
    const gradeId = refId(output.grade_id);
    const total = totals.get(gradeId) ?? { gradeId, batches: 0, bags: 0, weight: 0, amount: 0 };
    totals.set(gradeId, {
      gradeId,
      batches: total.batches + 1,
      bags: total.bags + (Number(output.bags) || 0),
      weight: total.weight + weightOf(output),
      amount: total.amount + (Number(output.total_amount) || 0),
    });
  }
  return [...totals.values()];
}

/** The grades a lot's memos can be about. */
export const gradesOfLot = (outputs: LotOutput[] | undefined, gradeName: (id: string) => string): ScopeGrade[] =>
  totalsByGrade(outputs ?? []).map(({ gradeId, batches, bags }) => ({
    id: gradeId,
    name: gradeName(gradeId),
    note: `${batches} ${batches === 1 ? 'batch' : 'batches'} · ${formatNumber(bags)} bags`,
  }));

/** Every batch of a grade priced at `rate` per kilo. */
export const withGradeRate = (outputs: LotOutput[], gradeId: string, rate: number): LotOutput[] =>
  outputs.map((output) =>
    output.grade_id === gradeId ? { ...output, total_amount: Number((rate * weightOf(output)).toFixed(2)) } : output
  );

/**
 * Prices the heaviest grade so that the outputs are worth what went in: it
 * takes whatever amount the other grades leave.
 */
export function balanceAmounts(outputs: LotOutput[], inputAmount: number): LotOutput[] | string {
  if (outputs.length === 0) return 'Add at least one output first';
  if (inputAmount <= 0) return 'The lot has no inputs with a value';
  const [heaviest, ...others] = totalsByGrade(outputs).sort((a, b) => b.weight - a.weight);
  const left = inputAmount - others.reduce((sum, grade) => sum + grade.amount, 0);
  if (left < 0) return 'The other grades are already worth more than what went in. Reduce them first';
  return withGradeRate(outputs, heaviest.gradeId, heaviest.weight > 0 ? left / heaviest.weight : 0);
}

/** Why the server would refuse to complete the lot, before asking it. */
export function completionBlockers(lot: Lot): string[] {
  const into = { weight: lot.total_input_weight ?? 0, amount: lot.total_input_amount ?? 0 };
  const out = { weight: lot.total_output_weight ?? 0, amount: lot.total_output_amount ?? 0 };
  if (!lot.total_input_bags) return ['It has no inputs'];
  if (!lot.outputs?.length) return ['It has no outputs'];
  const blockers: string[] = [];
  const weightOff = Math.abs(out.weight - into.weight);
  if (weightOff > into.weight * 0.05) {
    blockers.push(`The output weight is ${formatNumber(weightOff)} kg off the input; up to 5% is allowed`);
  }
  const amountOff = Math.abs(out.amount - into.amount);
  if (amountOff > 1) {
    blockers.push(`The output amount is ₹${formatNumber(amountOff)} off the input; up to ₹1 is allowed`);
  }
  return blockers;
}

export type OutputProblem = { field: keyof LotOutput; message: string };

export function outputProblem(output: LotOutput, lotDate?: string): OutputProblem | null {
  if (!output.grade_id) return { field: 'grade_id', message: 'Select a grade' };
  if (!output.bag_type_id) return { field: 'bag_type_id', message: 'Select a bag configuration' };
  if (!(output.bags > 0)) return { field: 'bags', message: 'Enter the number of bags' };
  if (!(output.avg_weight_per_bag > 0)) return { field: 'avg_weight_per_bag', message: 'Enter the weight per bag' };
  if (!output.location_id) return { field: 'location_id', message: 'Select a warehouse' };
  if (!output.sub_location_id) return { field: 'sub_location_id', message: 'Select a sub-location' };
  if (!output.date) return { field: 'date', message: 'Choose a date' };
  if (lotDate && isDayBefore(output.date, lotDate)) {
    return { field: 'date', message: `Cannot be before the lot date (${fmtISTDay(lotDate)})` };
  }
  return null;
}

/** What the server is sent. An amount of zero is left out, so it stays unpriced. */
export const outputPayload = (outputs: LotOutput[]) =>
  outputs.map((output) => ({
    ...output,
    total_amount: output.total_amount || undefined,
    date: new Date(output.date || today()).toISOString(),
  })) as LotOutput[];
