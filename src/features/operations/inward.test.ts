import { describe, expect, it } from 'vitest';

import {
  bagsFree,
  bagsLeftToBill,
  billState,
  billTarget,
  checkRows,
  grnBilling,
  inwardBlockedBy,
  isBillingLocked,
  isUnsaved,
  replaceAssignments,
  startingRows,
  withAllOn,
  withBags,
  withWeight,
} from './inward';
import type { BillAssignment, BillEntry, GenerateGrnEntry, InwardEntry } from '@/api/operations-api';

const bill = (patch: Partial<BillEntry> = {}) =>
  ({
    _id: 'b1',
    grn_id: 'g1',
    grade_id: 'bold',
    total_bags: 100,
    bill_weight: 5000,
    amount: 1000,
    ...patch,
  }) as BillEntry;
const assign = (bill_entry_id: string, grn_entry_item_id: string, assigned_bags: number, assigned_weight: number) =>
  ({
    _id: `${bill_entry_id}-${grn_entry_item_id}`,
    grn_id: 'g1',
    bill_entry_id,
    grn_entry_item_id,
    assigned_bags,
    assigned_weight,
  }) as BillAssignment;
const line = (_id: string, bags_used: number, grade_id = 'bold') => ({ _id, bags_used, grade_id });
const grn = (patch: Partial<GenerateGrnEntry> = {}) =>
  ({ _id: 'g1', total_bags: 100, entries: [line('l1', 60), line('l2', 40)], ...patch }) as unknown as GenerateGrnEntry;

describe('how far a GRN has come', () => {
  const stage = (bills: BillEntry[], rows: BillAssignment[] = [], inwards: Partial<InwardEntry>[] = []) =>
    grnBilling(grn(), bills, rows, inwards as InwardEntry[]).stage;

  it('goes from billing to assigning to ready to done', () => {
    expect(stage([])).toBe('billing');
    expect(stage([bill({ total_bags: 90 })])).toBe('billing');
    expect(stage([bill()])).toBe('assigning');
    const rows = [assign('b1', 'l1', 60, 3000), assign('b1', 'l2', 40, 2000)];
    expect(stage([bill()], rows)).toBe('ready');
    const inward = (id: string, item: string) => ({ grn_entry_item_id: item, bill_assignment_ids: [`b1-${id}`] });
    expect(stage([bill()], rows, [inward('l1', 'l1')])).toBe('ready');
    expect(stage([bill()], rows, [inward('l1', 'l1'), inward('l2', 'l2')])).toBe('done');
  });

  it('needs each bill assigned to its adjusted totals, not just enough bags overall', () => {
    const short = bill({ adjustment_bags: -2, adjustment_weight: -100 });
    expect(billTarget(short)).toEqual({ bags: 98, weight: 4900 });
    expect(stage([short], [assign('b1', 'l1', 60, 3000), assign('b1', 'l2', 40, 2000)])).toBe('assigning');
    expect(stage([short], [assign('b1', 'l1', 58, 2900), assign('b1', 'l2', 40, 2000)])).toBe('ready');
  });

  it('ignores other GRNs and says what is missing', () => {
    const state = grnBilling(grn(), [bill({ total_bags: 70 }), bill({ _id: 'b2', grn_id: 'g2' })], [], []);
    expect(state).toMatchObject({ bags: 70, pending: 30, progress: 0.7, stage: 'billing' });
    expect(inwardBlockedBy(state)).toBe('30 bags still have no bill');
    expect(inwardBlockedBy({ stage: 'ready', pending: 0 })).toBeUndefined();
  });

  it('locks once any of its lines is in stock', () => {
    expect(isBillingLocked(grn(), [{ grn_entry_item_id: 'elsewhere' }])).toBe(false);
    expect(isBillingLocked(grn(), [{ grn_entry_item_id: 'l2' }])).toBe(true);
    expect(isBillingLocked(grn({ inward_created: true }), [])).toBe(true);
  });
});

it('counts what is left to bill per grade, not counting the bill being edited', () => {
  const mixed = grn({ entries: [line('l1', 60), line('l2', 40, 'mcq'), line('l3', 10)] as never });
  const bills = [bill({ total_bags: 30 }), bill({ _id: 'b2', total_bags: 5 }), bill({ _id: 'b3', grade_id: 'mcq' })];
  expect(bagsLeftToBill(mixed, bills, 'bold')).toEqual({ billed: 35, left: 35 });
  expect(bagsLeftToBill(mixed, bills, 'bold', 'b1')).toEqual({ billed: 5, left: 65 });
});

describe('sharing a bill out over entries', () => {
  const lines = [line('l1', 60), line('l2', 40), line('l3', 40, 'mcq')];

  it('opens with what is saved, or everything on the only entry of its grade', () => {
    expect(startingRows(bill({ grade_id: 'mcq', total_bags: 40, bill_weight: 100 }), lines, [])).toEqual([
      { grn_entry_item_id: 'l3', assigned_bags: 40, assigned_weight: 100 },
    ]);
    expect(startingRows(bill(), lines, []).map((row) => row.assigned_bags)).toEqual(['', '']);
    expect(startingRows(bill(), lines, [assign('b1', 'l2', 40, 1)]).map((row) => row.assigned_bags)).toEqual(['', 40]);
  });

  it('gives each row its share of the weight, and the last bags exactly the rest', () => {
    const odd = bill({ total_bags: 3, bill_weight: 100 });
    let rows = withBags(startingRows(odd, lines, []), 'l1', 1, odd);
    expect(rows[0].assigned_weight).toBe(33.33);
    rows = withBags(rows, 'l2', 2, odd);
    expect(rows[1].assigned_weight).toBe(66.67);
    expect(checkRows(odd, rows, lines, []).valid).toBe(true);
    expect(withBags(rows, 'l1', '', odd)[0].assigned_weight).toBe('');
    expect(withBags(rows, 'l1', 0, odd)[0].assigned_weight).toBe(0);
  });

  it('refuses more bags than the entry has free or the bill has left', () => {
    const others = [assign('b2', 'l1', 30, 1)];
    expect(bagsFree(lines[0], 'b1', others)).toBe(30);
    expect(bagsFree(lines[0], 'b2', others)).toBe(60);
    const rows = withBags(startingRows(bill(), lines, []), 'l1', 31, bill());
    expect(checkRows(bill(), rows, lines, others).problems).toEqual({ l1: 'Only 30 bags of this entry are free' });
    const small = bill({ total_bags: 20 });
    expect(checkRows(small, withBags(rows, 'l1', 25, small), lines, others).problems.l1).toBe(
      'Only 20 bags of this bill are left'
    );
  });

  it('is valid only when bags and weight both add up', () => {
    const rows = withAllOn(startingRows(bill({ total_bags: 60 }), lines, []), 'l1', bill({ total_bags: 60 }));
    expect(checkRows(bill({ total_bags: 60 }), rows, lines, []).valid).toBe(true);
    const light = checkRows(bill({ total_bags: 60 }), withWeight(rows, 'l1', 4999.98), lines, []);
    expect(light).toMatchObject({ bagsMatch: true, weightMatch: false, valid: false });
  });

  it('knows when what is shown is not saved, and saves the other bills with it', () => {
    const saved = [assign('b1', 'l1', 60, 3000), assign('b2', 'l2', 5, 9)];
    const rows = startingRows(bill(), lines, saved);
    expect(isUnsaved('b1', rows, saved)).toBe(false);
    const changed = withBags(rows, 'l2', 40, bill());
    expect(isUnsaved('b1', changed, saved)).toBe(true);
    expect(replaceAssignments(saved, 'b1', changed)).toEqual([
      { bill_entry_id: 'b2', grn_entry_item_id: 'l2', assigned_bags: 5, assigned_weight: 9 },
      { bill_entry_id: 'b1', grn_entry_item_id: 'l1', assigned_bags: 60, assigned_weight: 3000 },
      { bill_entry_id: 'b1', grn_entry_item_id: 'l2', assigned_bags: 40, assigned_weight: 2000 },
    ]);
  });

  it('tells assigned, partial and unassigned bills apart', () => {
    expect(billState(bill(), [])).toBe('unassigned');
    expect(billState(bill(), [assign('b1', 'l1', 60, 3000)])).toBe('partial');
    expect(billState(bill(), [assign('b1', 'l1', 100, 5000)])).toBe('assigned');
  });
});
