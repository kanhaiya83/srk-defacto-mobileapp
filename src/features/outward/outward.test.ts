import { describe, expect, it } from 'vitest';

import {
  companiesOf,
  dispatchPayload,
  openPreOutwards,
  outwardAmount,
  outwardProblem,
  outwardRows,
  preOutwardOption,
  trucksByOutward,
  type OutwardDraft,
} from './outward';
import type { OutwardEntry, PreOutward } from '@/api/operations-api';
import { newRow, type StockSource } from '@/features/stock/rows';

const entry = (id: string, company?: string) =>
  ({ id, entryNo: id.toUpperCase(), company, left: { bags: 10, weight: 500 } }) as StockSource;
const stock = [entry('own', 'Alpha'), entry('shared')];
const row = (ledger: string, bags = 4) => newRow({ ledger, bags, weight: bags * 50, date: '2026-05-01' });
const draft = (patch: Partial<OutwardDraft> = {}): OutwardDraft => ({
  preOutward: { date: '2026-04-30T18:30:00.000Z' },
  date: '2026-05-01',
  rows: [row('own')],
  stock,
  companies: {},
  ...patch,
});
const outward = {
  _id: 'o',
  date: '2026-05-01T18:30:00.000Z',
  dispatches: [
    {
      _id: 'd1',
      stock_ledger_id: { _id: 'own', company_id: { _id: 'a', company_name: 'Alpha' } },
      bags_dispatched: 4,
      dispatched_weight: 200,
      rate_per_kg: 10,
    },
    { _id: 'd2', stock_ledger_id: { _id: 'shared' }, company_id: 'b', bags_dispatched: 2, dispatched_weight: 100 },
  ],
} as unknown as OutwardEntry;

describe('outward', () => {
  it('opens its rows, companies and worth', () => {
    expect(outwardRows(outward)).toMatchObject([
      { id: 'd1', ledger: 'own', bags: 4, weight: 200, date: '2026-05-02' },
      { id: 'd2', ledger: 'shared' },
    ]);
    expect(companiesOf(outward, { companyName: () => 'Beta' })).toBe('Alpha, Beta');
    expect(outwardAmount(outward)).toBe(2000);
  });

  it('finds the first thing wrong', () => {
    expect(outwardProblem(draft())).toBeNull();
    expect(outwardProblem(draft({ preOutward: undefined }))?.key).toBe('preoutward_id');
    expect(outwardProblem(draft({ date: '2026-04-30' }))?.key).toBe('date');
    expect(outwardProblem(draft({ rows: [] }))?.key).toBe('rows');
    expect(outwardProblem(draft({ rows: [row('own', 6), row('own', 6)] }))?.message).toMatch(/only 10 bags/);
  });

  it('asks which company sends stock of the whole group', () => {
    const shared = row('shared');
    const rows = [row('own'), shared];
    expect(outwardProblem(draft({ rows }))?.key).toBe(`company:${shared.key}`);
    expect(outwardProblem(draft({ rows, companies: { [shared.key]: 'b' } }))).toBeNull();
    const payload = dispatchPayload(rows, stock, { [rows[0].key]: 'x', [shared.key]: 'b' }, { [shared.key]: ' last ' });
    expect(payload).toEqual([
      { stock_ledger_id: 'own', bags_dispatched: 4, dispatched_weight: 200 },
      { stock_ledger_id: 'shared', bags_dispatched: 4, dispatched_weight: 200, company_id: 'b', remarks: 'last' },
    ]);
  });

  it('sends from pre-outwards with bags left on open orders', () => {
    const preOutward = (patch: object) =>
      ({ _id: 'p', preout_no: 3, total_bags_remaining: 5, sale_order_id: { order_no: 8 }, ...patch }) as PreOutward;
    const open = preOutward({ commodities: [{ commodity_name: 'Zeera' }] });
    expect(
      openPreOutwards([
        open,
        preOutward({ total_bags_remaining: 0 }),
        preOutward({ sale_order_id: { is_completed: true } }),
      ])
    ).toEqual([open]);
    expect(preOutwardOption(open)).toMatchObject({ label: '#3 · Zeera', description: 'Order #8 · 5 bags left' });
  });

  it('finds the truck of an outward', () => {
    const trucks = trucksByOutward([{ _id: 'w1', outward_id: { _id: 'o' } }, { _id: 'w2' }] as any[]);
    expect(trucks.get('o')?._id).toBe('w1');
    expect(trucks.size).toBe(1);
  });
});
