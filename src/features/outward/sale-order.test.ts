import { describe, expect, it } from 'vitest';

import {
  canToggleOrder,
  gradeFills,
  itemsChanged,
  newOrderLine,
  orderOption,
  orderProblem,
  orderTotals,
  orderValues,
  type OrderLine,
  type SaleOrderValues,
} from './sale-order';
import type { SaleOrder } from '@/api/operations-api';

const line = (patch: Partial<OrderLine> = {}) =>
  newOrderLine({ commodity_id: 'zeera', grade_id: 'bold', bags: 10, total_weight: 500, rate: 300, ...patch });
const values = (patch: Partial<SaleOrderValues> = {}): SaleOrderValues => ({
  ...orderValues(),
  vendor_id: 'buyer',
  lines: [line()],
  ...patch,
});
const order = {
  _id: 'o',
  order_no: 4,
  date: '2026-05-01T18:30:00.000Z',
  is_completed: false,
  vendor_id: { _id: 'buyer', vendor_name: 'Mehta' },
  orders: [
    {
      commodity_id: { _id: 'zeera', commodity_name: 'Zeera' },
      grade_id: { _id: 'bold' },
      bags: 10,
      total_weight: 500,
      rate: 300,
    },
    { commodity_id: { _id: 'zeera', commodity_name: 'Zeera' }, grade_id: 'mcq', bags: 5, total_weight: 250.4, rate: 0 },
  ],
} as unknown as SaleOrder;

describe('sale order', () => {
  it('opens a saved order with plain ids and Indian days', () => {
    expect(orderValues(order)).toMatchObject({
      date: '2026-05-02',
      delivery_by_date: '',
      vendor_id: 'buyer',
      lines: [
        { commodity_id: 'zeera', grade_id: 'bold' },
        { grade_id: 'mcq', rate: 0 },
      ],
    });
    expect(orderValues().lines).toHaveLength(1);
  });

  it('finds the first thing wrong, and where', () => {
    const second = line({ grade_id: 'mcq' });
    const wrong = (patch: Partial<OrderLine>) => orderProblem(values({ lines: [line(), { ...second, ...patch }] }));
    expect(orderProblem(values())).toBeNull();
    expect(orderProblem(values({ vendor_id: '' }))?.key).toBe('vendor_id');
    expect(orderProblem(values({ lines: [] }))?.key).toBe('lines');
    expect(wrong({ commodity_id: '' })).toMatchObject({ line: second.key, key: 'commodity_id' });
    expect(wrong({ grade_id: '' })?.key).toBe('grade_id');
    expect(wrong({ grade_id: 'bold' })?.message).toMatch(/already on the order/);
    expect(wrong({ bags: '' })?.key).toBe('bags');
    expect(wrong({ total_weight: 0 })?.key).toBe('total_weight');
    expect(wrong({ rate: '' })?.key).toBe('rate');
    expect(wrong({ rate: 0 })).toBeNull();
  });

  it('knows whether its items changed', () => {
    const saved = orderValues(order);
    expect(itemsChanged({ ...saved, date: '2026-06-01', is_completed: true }, order)).toBe(false);
    expect(itemsChanged({ ...saved, lines: saved.lines.slice(1) }, order)).toBe(true);
  });

  it('can be completed once something was sent, and always reopened', () => {
    expect(canToggleOrder(order)).toBe(false);
    expect(canToggleOrder({ ...order, has_outward: true })).toBe(true);
    expect(canToggleOrder({ ...order, is_completed: true })).toBe(true);
  });

  it('describes and totals an order', () => {
    expect(orderOption(order)).toMatchObject({ label: 'Order #4 · Mehta', description: 'Zeera · 15 bags · 750 kg' });
    expect(orderTotals(order.orders)).toMatchObject({ bags: 15, amount: 150000 });
  });

  it('sets what is taken against what was ordered, by grade', () => {
    const entries = [
      { _id: 'e1', grade_id: { _id: 'bold' } },
      { _id: 'e2', grade_id: 'bold' },
      { _id: 'e3', grade_id: 'cleaned' },
    ] as any[];
    const rows = [
      { ledger: 'e1', bags: 4, weight: 200 },
      { ledger: 'e2', bags: 8, weight: 400 },
      { ledger: 'e3', bags: 1, weight: 50 },
      { ledger: 'gone', bags: 1, weight: 50 },
    ];
    expect(gradeFills(order, rows, entries, { gradeName: (id) => String(id) })).toMatchObject([
      { id: 'bold', extra: false, ordered: { bags: 10 }, filled: { bags: 12, weight: 600 } },
      { id: 'mcq', extra: false, filled: { bags: 0 } },
      { id: 'cleaned', extra: true, ordered: { bags: 0 }, filled: { bags: 1 } },
    ]);
  });
});
