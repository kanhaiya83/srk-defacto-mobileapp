import { describe, expect, it } from 'vitest';

import { bagsShort, duplicateLines, grnProblem, newLine, withDefaults, type GrnLine, type GrnMasters } from './grn';

const full = (patch: Partial<GrnLine> = {}) =>
  newLine({
    commodity_id: 'jeera',
    grade_id: 'bold',
    bag_type_id: 'jute50',
    bags_used: 60,
    location_id: 'w1',
    sub_location_id: 'row1',
    sample_collected: true,
    ...patch,
  });

describe('withDefaults', () => {
  const masters: GrnMasters = {
    commodities: [{ _id: 'dhaniya', is_default: true }, { _id: 'jeera' }],
    grades: [
      { _id: 'bold', commodity_id: 'jeera', is_default: true },
      { _id: 'mcq', commodity_id: 'jeera' },
    ],
    bagTypes: [{ _id: 'jute', is_default: true }, { _id: 'pp' }],
    bagTypeConfigs: [
      { _id: 'jute50', bag_type_id: 'jute', is_default: true },
      { _id: 'pp50', bag_type_id: 'pp' },
    ],
    locations: [{ _id: 'w1', is_default: true }],
  };

  it('fills a new line, leaving a grade default of another commodity out', () => {
    expect(withDefaults([newLine()], masters)[0]).toMatchObject({
      commodity_id: 'dhaniya',
      grade_id: '',
      base_bag_type_id: 'jute',
      bag_type_id: 'jute50',
      location_id: 'w1',
      sub_location_id: '',
    });
  });

  it('only offers a commodity the truck carries', () => {
    expect(withDefaults([newLine()], masters, ['jeera'])[0].commodity_id).toBe('');
  });

  it('keeps what was chosen', () => {
    const line = newLine({ commodity_id: 'jeera', grade_id: 'mcq', base_bag_type_id: 'pp', location_id: 'w2' });
    expect(withDefaults([line], masters)[0]).toEqual(line);
  });

  it('returns the same list once there is nothing to fill', () => {
    const lines = withDefaults([newLine({ commodity_id: 'jeera' })], masters);
    expect(withDefaults(lines, masters)).toBe(lines);
  });
});

describe('grnProblem', () => {
  const wbi = { date: '2026-04-10T00:00:00+05:30', commodity_ids: ['jeera'] };
  const grn = { wbi_id: '4', date: '2026-04-10', total_bags: 100, entries: [full()] };
  const problem = (patch: object, truck = wbi) => grnProblem({ ...grn, ...patch }, truck, (id) => id);

  it('accepts a complete GRN, also with bags still short', () => {
    expect(problem({})).toBeNull();
    expect(bagsShort(grn)).toBe(40);
  });

  it('needs a weigh-in, a line and no more bags than the truck had', () => {
    expect(problem({ wbi_id: '' })).toMatchObject({ key: 'wbi_id' });
    expect(problem({ entries: [] })?.message).toMatch('at least one');
    expect(problem({ entries: [full({ bags_used: 101 })] })?.message).toBe(
      'The entries use 1 more bags than the WBI has'
    );
  });

  it('points at the line and the field that is missing', () => {
    const second = full({ sub_location_id: 'row2', bags_used: 0 });
    expect(problem({ entries: [full(), second] })).toMatchObject({ line: second._id, key: 'bags_used' });
    const unsampled = full({ sample_collected: false });
    expect(problem({ entries: [unsampled] })).toMatchObject({ key: 'sample_not_collected_reason' });
  });

  it('does not ask a saved line again why it has no sample', () => {
    const unsampled = full({ sample_collected: false });
    const grn = { wbi_id: '1', date: '2026-05-02', total_bags: 100, entries: [unsampled] };
    expect(grnProblem(grn, undefined, String, [unsampled._id])).toBeNull();
    expect(grnProblem(grn, undefined, String, ['another'])).toMatchObject({ key: 'sample_not_collected_reason' });
  });

  it('refuses the same goods in the same place twice', () => {
    const lines = [full({ bags_used: 1 }), full({ bags_used: 2 })];
    expect(duplicateLines(lines)).toEqual([lines[1]._id]);
    expect(problem({ entries: lines })).toMatchObject({ line: lines[1]._id });
  });

  it('refuses a date before the weigh-in', () => {
    expect(problem({ date: '2026-04-09' })).toMatchObject({ key: 'date' });
  });

  it('needs a line for every commodity on a mixed truck', () => {
    expect(problem({}, { ...wbi, commodity_ids: ['jeera', 'saunf'] })?.message).toMatch('Missing: saunf');
  });
});
