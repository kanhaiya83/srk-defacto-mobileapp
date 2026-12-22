import { describe, expect, it } from 'vitest';

import { gradesOf, newLine, stockProblem, totalsOf, usedOfLine, valuesFrom, withDefaults } from './initial-stock';

const saved = {
  _id: 'l1',
  line_no: 1,
  grade_id: { _id: 'g1' },
  bag_type_id: { _id: 'c1', bag_type_id: 't1' },
  bags: 10,
  weight: 500,
  amount: 1000,
  stock_ledger_id: { allocated_bags: 2, transferred_bags: 1, allocated_weight: 100, transferred_weight: 50 },
};
const entry = {
  _id: 'e',
  stock_no: 4,
  date: '2026-01-01T18:30:00.000Z',
  lot_ref: 'L-1',
  source: 'OTHER',
  commodity_id: { _id: 'm' },
  company_group_id: { _id: 'gr' },
  company_id: { _id: 'co' },
  location_id: { _id: 'w' },
  sub_location_id: 's',
  lines: [saved],
} as any;

describe('initial stock', () => {
  it('counts what was used by any route', () => {
    expect(usedOfLine(saved)).toEqual({ bags: 3, weight: 150 });
    expect(usedOfLine({ stock_ledger_id: 'id' })).toEqual({ bags: 0, weight: 0 });
    expect(totalsOf(entry)).toEqual({ bags: 10, used: 3, weight: 500, amount: 1000 });
    expect(gradesOf({ lines: [saved, saved] } as any, (id) => id.toUpperCase())).toEqual([{ id: 'g1', name: 'G1' }]);
  });

  it('reads a saved entry back into the form, on its IST day', () => {
    const form = valuesFrom(entry);
    expect(form).toMatchObject({ date: '2026-01-02', company_id: 'co', lot_ref: 'L-1' });
    expect(form.lines[0]).toMatchObject({ key: 'l1', grade_id: 'g1', bagType: 't1', bag_type_id: 'c1' });
    expect(stockProblem(form, [saved])).toBeNull();
  });

  it('asks for the header first, then each line', () => {
    expect(stockProblem(valuesFrom())?.key).toBe('lot_ref');
    const form = valuesFrom(entry);
    expect(stockProblem({ ...form, lines: [] })?.key).toBe('lines');
    const line = { ...form.lines[0], _id: undefined, key: 'new' };
    expect(stockProblem({ ...form, lines: [{ ...line, bags: 0 }] })).toMatchObject({ key: 'bags', line: 'new' });
    expect(stockProblem({ ...form, lines: [{ ...line, amount: 0 }] })).toBeNull();
    expect(stockProblem({ ...form, lines: [form.lines[0], line] })?.message).toBe('Same grade and bags as grade 1');
  });

  it('keeps what was used', () => {
    const form = valuesFrom(entry);
    const with_ = (patch: object) => stockProblem({ ...form, lines: [{ ...form.lines[0], ...patch }] }, [saved]);
    expect(with_({ bags: 2 })?.key).toBe('bags');
    expect(with_({ bags: 3, weight: 149 })?.key).toBe('weight');
    expect(with_({ bags: 3, weight: 150 })).toBeNull();
  });

  it('fills new lines with the defaults, and only those', () => {
    const masters = {
      grades: [
        { _id: 'g1', commodity_id: 'm', is_default: true },
        { _id: 'g2', commodity_id: 'x', is_default: true },
      ],
      bagTypes: [{ _id: 't1', is_default: true }],
      bagTypeConfigs: [{ _id: 'c1', bag_type_id: 't1', is_default: true }],
    };
    expect(withDefaults([newLine()], 'm', masters)[0]).toMatchObject({
      grade_id: 'g1',
      bagType: 't1',
      bag_type_id: 'c1',
    });
    expect(withDefaults([newLine()], '', masters)[0].grade_id).toBe('');
    const chosen = [{ ...newLine(), grade_id: 'g9', bagType: 't9' }];
    expect(withDefaults(chosen, 'm', masters)).toBe(chosen);
    const old = [{ ...newLine(), _id: 'l' }];
    expect(withDefaults(old, 'm', masters)).toBe(old);
  });
});
