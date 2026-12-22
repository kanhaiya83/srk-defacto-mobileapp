import { describe, expect, it } from 'vitest';

import {
  preOutwardRows,
  preOutwardSources,
  preOutwardStatus,
  preOutwardTotals,
  sentByEntry,
  stockFor,
} from './pre-outward';
import type { PreOutward, SaleOrder } from '@/api/operations-api';
import type { MasterLookups } from '@/features/operations/lookups';

const lookups = {
  subLocationName: () => '—',
  locationName: () => 'Alpha',
  gradeName: (id: string) => `grade ${id}`,
  companyName: (id: string) => `company ${id}`,
} as unknown as MasterLookups;

const row = (ledger: unknown, bags: number, sent: number) => ({
  _id: `${bags}-${sent}`,
  stock_ledger_id: ledger,
  entry_no: 'IS-1',
  bags_allocated: bags,
  allocated_weight: bags * 50,
  dispatched_bags: sent,
  remaining_bags: bags - sent,
  remaining_weight: (bags - sent) * 50,
  rate_per_kg: 200,
  date: '2026-05-01T18:30:00.000Z',
});
const preOutward = {
  _id: 'p',
  preout_no: 3,
  allocations: [row('a', 10, 10), row('a', 5, 2), row({ _id: 'b', entry_no: 'IS-2', grade_id: 'g' }, 4, 0)],
  total_bags_allocated: 19,
  total_bags_dispatched: 12,
  total_bags_remaining: 7,
} as unknown as PreOutward;

describe('pre-outward', () => {
  it('opens its rows with plain ids and Indian days', () => {
    expect(preOutwardRows(preOutward)[2]).toMatchObject({
      id: '4-0',
      ledger: 'b',
      bags: 4,
      weight: 200,
      date: '2026-05-02',
    });
  });

  it('knows what has been sent of each entry', () => {
    expect([...sentByEntry(preOutward)]).toEqual([['a', { bags: 12, weight: 600 }]]);
    expect(preOutwardTotals(preOutward)).toEqual({ allocated: 19, sent: 12, left: 7, weight: 950, amount: 190000 });
    expect(preOutwardStatus(preOutward).label).toBe('7 bags to send');
    expect(preOutwardStatus({ ...preOutward, total_bags_remaining: 0 }).label).toBe('All sent');
  });

  it('offers what is left of each entry, once, with what this outward holds', () => {
    const [a, b] = preOutwardSources(preOutward, lookups, new Map([['a', { bags: 2, weight: 100 }]]));
    expect(a).toMatchObject({ id: 'a', entryNo: 'IS-1', original: 15, left: { bags: 5, weight: 250 } });
    expect(b).toMatchObject({ id: 'b', entryNo: 'IS-2', grade: 'grade g', left: { bags: 4, weight: 200 } });
  });

  it('finds the stock for an order', () => {
    const order = { orders: [{ commodity_id: { _id: 'zeera' } }] } as unknown as SaleOrder;
    const stock = [
      { _id: 1, commodity_id: 'zeera', company_group_id: { _id: 'g' } },
      { _id: 2, commodity_id: 'saunf', company_group_id: 'g' },
      { _id: 3, commodity_id: 'zeera', company_group_id: 'other' },
    ] as any[];
    expect(stockFor(stock, order, 'g').map((entry) => entry._id)).toEqual([1]);
    expect(stockFor(stock, undefined, 'g')).toEqual([]);
  });
});
