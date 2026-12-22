import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/api/operations-api', () => ({ originSourceLabel: () => '' }));

import { groupParts, groupStock } from './grouping';
import { buildLookupMaps } from './helpers';
import type { StockLedgerEntry } from '@/api/operations-api';

const maps = buildLookupMaps(
  [
    { _id: 'c1', commodity_name: 'Zeera' },
    { _id: 'c2', commodity_name: 'Sauf' },
  ] as any,
  [{ _id: 'co', company_name: 'Sohan Trading' }] as any,
  [{ _id: 'g', group_name: 'Sohan Group' }] as any,
  [],
  [],
  [],
  [],
  []
);

const entry = (patch: Partial<StockLedgerEntry>) =>
  ({
    _id: Math.random().toString(),
    commodity_id: 'c1',
    company_group_id: 'g',
    original_bags: 100,
    original_weight: 5000,
    original_amount: 50000,
    rate_per_kg: 10,
    allocated_bags: 0,
    allocated_weight: 0,
    outward_allocated_bags: 0,
    outward_allocated_weight: 0,
    consumed_bags: 0,
    consumed_weight: 0,
    outward_bags: 0,
    outward_weight: 0,
    transferred_bags: 0,
    transferred_weight: 0,
    createdAt: '2026-12-20T05:00:00.000Z',
    ...patch,
  }) as StockLedgerEntry;

describe('groupStock', () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-22T06:00:00Z') }));
  afterEach(() => void vi.useRealTimers());

  it('counts bags moved to another entry once', () => {
    const [zeera] = groupStock(
      [
        entry({ transferred_bags: 40, transferred_weight: 2000, consumed_bags: 10, consumed_weight: 500 }),
        entry({ original_bags: 40, original_weight: 2000, original_amount: 20000 }),
      ],
      'commodity',
      maps
    );
    expect(zeera).toMatchObject({
      label: 'Zeera',
      entries: 2,
      totalBags: 100,
      totalWeight: 5000,
      totalValue: 50000,
      availableBags: 90,
      availableWeight: 4500,
      availableValue: 45000,
      consumedBags: 10,
    });
    // The parts of the bar are the whole.
    expect(groupParts(zeera).reduce((sum, part) => sum + part.value, 0)).toBe(zeera.totalBags);
  });

  it('puts the largest first, and the stock of a company apart from that of its group', () => {
    const groups = groupStock([entry({}), entry({ company_id: 'co', original_bags: 200 })], 'company', maps);
    expect(groups.map((group) => group.label)).toEqual(['Sohan Trading', 'Sohan Group']);
  });

  it('orders ages from new to old, undated last', () => {
    const groups = groupStock(
      [
        entry({ createdAt: undefined, original_bags: 900 }),
        entry({ createdAt: '2026-01-01T00:00:00Z', original_bags: 500 }),
        entry({}),
      ],
      'ageing',
      maps
    );
    expect(groups).toHaveLength(3);
    expect(groups[0].entries).toBe(1);
    expect(groups[0].totalBags).toBe(100);
    expect(groups[1].totalBags).toBe(500);
    expect(groups[2].label).toBe('Undated');
  });
});
