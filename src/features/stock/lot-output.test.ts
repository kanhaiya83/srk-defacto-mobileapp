import { describe, expect, it } from 'vitest';

import {
  balanceAmounts,
  completionBlockers,
  gradesOfLot,
  outputPayload,
  outputProblem,
  totalsByGrade,
  withGradeRate,
} from './lot-output';
import type { Lot, LotOutput } from '@/api/operations-api';

const output = (patch: Partial<LotOutput> = {}): LotOutput => ({
  _id: 'o1',
  grade_id: 'bold',
  bag_type_id: 'jute',
  bags: 40,
  avg_weight_per_bag: 50,
  total_amount: 0,
  location_id: 'l',
  sub_location_id: '1',
  date: '2026-05-10',
  ...patch,
});

describe('lot outputs', () => {
  const outputs = [
    output(),
    output({ _id: 'o2', bags: 20 }),
    output({ _id: 'o3', grade_id: 'mcq', bags: 10, total_amount: 50000 }),
  ];

  it('totals the batches of each grade', () => {
    expect(totalsByGrade(outputs)).toEqual([
      { gradeId: 'bold', batches: 2, bags: 60, weight: 3000, amount: 0 },
      { gradeId: 'mcq', batches: 1, bags: 10, weight: 500, amount: 50000 },
    ]);
    expect(gradesOfLot(outputs, (id) => id.toUpperCase())[0]).toEqual({
      id: 'bold',
      name: 'BOLD',
      note: '2 batches · 60 bags',
    });
  });

  it('gives the heaviest grade the amount the others leave', () => {
    const balanced = balanceAmounts(outputs, 650000) as LotOutput[];
    expect(balanced.map((item) => item.total_amount)).toEqual([400000, 200000, 50000]);
    expect(balanceAmounts(outputs, 40000)).toMatch(/already worth more/);
    expect(balanceAmounts([], 1)).toMatch(/at least one output/);
    expect(balanceAmounts(outputs, 0)).toMatch(/no inputs/);
  });

  it('prices every batch of a grade at its rate', () => {
    expect(withGradeRate(outputs, 'bold', 199.995).map((item) => item.total_amount)).toEqual([399990, 199995, 50000]);
  });

  it('says what is missing, and refuses a day before the lot', () => {
    expect(outputProblem(output(), '2026-05-10')).toBeNull();
    expect(outputProblem(output({ grade_id: '' }))?.field).toBe('grade_id');
    expect(outputProblem(output({ sub_location_id: '' }))?.field).toBe('sub_location_id');
    expect(outputProblem(output({ date: '2026-05-09' }), '2026-05-10')?.message).toMatch(/10 May 2026/);
  });

  it('leaves out an amount that was never set', () => {
    const [first, , third] = outputPayload(outputs);
    expect(first).toMatchObject({ _id: 'o1', total_amount: undefined, date: '2026-05-10T00:00:00.000Z' });
    expect(third.total_amount).toBe(50000);
  });

  it('knows what the server asks for before a lot is complete', () => {
    const lot = (patch: object) =>
      ({
        outputs,
        total_input_bags: 70,
        total_input_weight: 3600,
        total_input_amount: 650000,
        total_output_weight: 3500,
        total_output_amount: 650000.5,
        ...patch,
      }) as Lot;
    expect(completionBlockers(lot({}))).toEqual([]);
    expect(completionBlockers(lot({ outputs: [] }))).toEqual(['It has no outputs']);
    expect(completionBlockers(lot({ total_output_weight: 3000, total_output_amount: 600000 }))).toHaveLength(2);
  });
});
