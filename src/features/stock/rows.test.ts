import { describe, expect, it } from 'vitest';

import {
  floorOf,
  newRow,
  overdrawn,
  preLotRows,
  preLotSources,
  quantityProblem,
  suggestWeight,
  takeProblem,
  usedByLots,
  valueOf,
  weightProblem,
  without,
  type StockSource,
} from './rows';
import type { PreLot } from '@/api/operations-api';
import type { MasterLookups } from '@/features/operations/lookups';

const entry = (patch: Partial<StockSource> = {}): StockSource => ({
  id: 'a',
  entryNo: '12',
  grade: 'Bold',
  original: 100,
  left: { bags: 60, weight: 3000 },
  rate: 200,
  weightPerBag: 50,
  ...patch,
});
const row = (bags: number, weight: number, ledger = 'a', id?: string) =>
  newRow({ id, ledger, bags, weight, date: '2026-05-10' });

const lookups = {
  gradeName: () => 'Bold',
  locationName: () => 'Alpha',
  subLocationName: () => '—',
  companyName: () => 'Traders',
} as unknown as MasterLookups;

const preLot = {
  allocations: [
    { _id: '1', stock_ledger_id: 'a', bags_allocated: 10, allocated_weight: 500, date: '2026-05-01' },
    { _id: '2', stock_ledger_id: 'a', bags_allocated: 5, allocated_weight: 250, date: '2026-05-02' },
    {
      _id: '3',
      stock_ledger_id: { _id: 'b', entry_no: '13', lot_ref: 'L-9' },
      bags_allocated: 4,
      allocated_weight: 200,
    },
  ].map((line) =>
    line.stock_ledger_id === 'a'
      ? {
          ...line,
          entry_no: '12',
          consumed_by_lots: 8,
          consumed_weight_by_lots: 400,
          remaining_for_lots: 7,
          remaining_weight_for_lots: 350,
          inward_rate: 200,
        }
      : line
  ),
} as unknown as PreLot;

describe('taking bags from stock', () => {
  it('holds back what the rows already take, and values them', () => {
    const rows = [row(10, 500), row(5, 260), row(1, 1, 'gone')];
    expect(without([entry()], rows)[0].left).toEqual({ bags: 45, weight: 2240 });
    expect(valueOf(rows, [entry()])).toBe(152000);
  });

  it('checks a quantity against what is left, what is used, and the first day', () => {
    const limits = { max: { bags: 60, weight: 3000 }, from: { day: '2026-05-10', of: 'Pre-Lot 4' } };
    const check = (bags: number | '', weight: number | '', date = '2026-05-10') =>
      quantityProblem({ bags, weight, date }, limits)?.message ?? null;
    expect(check('', '')).toBe('Enter the number of bags');
    expect(check(61, 3000)).toBe('Only 60 bags are left');
    expect(check(10, 3001)).toBe('Only 3,000 kg is left');
    expect(check(10, 500, '2026-05-09')).toBe('Cannot be before Pre-Lot 4 (10 May 2026)');
    expect(check(10, 500)).toBeNull();
    expect(
      quantityProblem(
        { bags: 3, weight: 200, date: '2026-05-10' },
        { max: limits.max, min: { bags: 4, weight: 200, reason: 'Lots have used this entry' } }
      )?.message
    ).toBe('Lots have used this entry: keep at least 4 bags');
  });

  it('suggests the weight, and gives the last bags all that is left', () => {
    expect(suggestWeight(10, { bags: 60, weight: 3000 })).toBe(500);
    expect(suggestWeight(60, { bags: 60, weight: 2990.5 }, 50)).toBe(2990.5);
    expect(suggestWeight(10, { bags: 60, weight: 3000 }, 49)).toBe(490);
  });

  it('names the entry asked for too much of', () => {
    expect(overdrawn([row(40, 2000), row(21, 900)], [entry()])).toBe('Entry #12: only 60 bags available, 61 asked for');
    expect(overdrawn([row(60, 3000)], [entry()])).toBeNull();
  });
});

describe('a pre-lot as stock for lots', () => {
  it('joins the rows of an entry and adds back what this lot already holds', () => {
    const own = new Map([['a', { bags: 3, weight: 150 }]]);
    const [first, second] = preLotSources(preLot, lookups, own);
    expect(first).toMatchObject({ id: 'a', entryNo: '12', original: 15, left: { bags: 10, weight: 500 }, rate: 200 });
    expect(second).toMatchObject({ id: 'b', entryNo: '13', lotRef: 'L-9', left: { bags: 4, weight: 200 } });
  });

  it('keeps what lots have used, wherever in the entry it is', () => {
    const rows = preLotRows(preLot);
    const used = usedByLots(preLot);
    expect(used.get('a')).toEqual({ bags: 8, weight: 400 });
    // The other row holds 5, so this one may go down to 3.
    expect(floorOf(rows[0], rows, used)).toEqual({ bags: 3, weight: 150 });
    expect(floorOf(rows[2], rows, used)).toEqual({ bags: 0, weight: 0 });
  });
});

describe('weight taken with its bags', () => {
  const entry = { id: 'e', entryNo: 'IS-1-1', left: { bags: 10, weight: 500 } } as StockSource;
  const row = (bags: number, weight: number) => newRow({ ledger: 'e', bags, weight, date: '2026-05-01' });

  it('lets part of an entry go, and all of it', () => {
    expect(weightProblem(entry, { bags: 4, weight: 200 })).toBeNull();
    expect(weightProblem(entry, { bags: 10, weight: 500 })).toBeNull();
  });
  it('keeps bags and weight together', () => {
    expect(weightProblem(entry, { bags: 10, weight: 480 })).toMatch(/must take all 500 kg/);
    expect(weightProblem(entry, { bags: 4, weight: 500 })).toMatch(/6 bags would stay with none/);
    expect(weightProblem(entry, { bags: 4, weight: 0 })).toMatch(/above 0/);
  });
  it('adds up the rows of an entry, and lets saved ones be', () => {
    expect(takeProblem([row(4, 200), row(6, 300)], [entry])).toBeNull();
    expect(takeProblem([row(4, 200), row(6, 250)], [entry])).toMatch(/must take all/);
    expect(takeProblem([row(4, 200), row(7, 250)], [entry])).toMatch(/only 10 bags/);
    expect(takeProblem([row(10, 450)], [entry], [row(4, 200), row(6, 250)])).toBeNull();
  });
});
