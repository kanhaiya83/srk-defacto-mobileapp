import { describe, expect, it } from 'vitest';

import {
  freeOutwards,
  isDispatched,
  loadedProblem,
  nextWboId,
  outwardOnTruck,
  outwardOption,
  wboProblem,
  wboValues,
  type WboValues,
} from './wbo';
import type { OutwardEntry, OutwardWeighBridgeEntry } from '@/api/operations-api';

const outward = {
  _id: 'o1',
  outward_no: 12,
  vendor_id: { _id: 'v', vendor_name: 'Mehta' },
  date: '2026-05-01T18:30:00.000Z',
  total_bags: 40,
  total_weight: 2000,
} as unknown as OutwardEntry;
const entry = (patch: object = {}) =>
  ({
    _id: 'w1',
    wbo_id: '7',
    date: '2026-05-02',
    slip_number: 'S1',
    empty_weight: 3000,
    ...patch,
  }) as OutwardWeighBridgeEntry;
const form = (patch: Partial<WboValues> = {}): WboValues => ({ ...wboValues(entry(), ''), ...patch });

describe('outward weigh bridge', () => {
  it('has sent a truck once it has an outward and a loaded weight', () => {
    expect(isDispatched(entry())).toBe(false);
    expect(isDispatched(entry({ outward_id: outward }))).toBe(false);
    expect(isDispatched(entry({ outward_id: outward, weight_fully_loaded: 5000 }))).toBe(true);
    expect(outwardOnTruck(entry({ outward_id: outward }))).toBe('#12 · Mehta');
    expect(outwardOnTruck(entry())).toBeNull();
  });

  it('offers outwards that no other truck has', () => {
    const taken = [entry({ outward_id: outward })];
    expect(freeOutwards([outward], taken)).toEqual([]);
    expect(freeOutwards([outward], taken, 'w1')).toEqual([outward]);
    expect(outwardOption(outward).label).toBe('#12 · Mehta');
    expect(nextWboId([entry(), entry({ wbo_id: '12' }), entry({ wbo_id: 'x' })])).toBe('13');
  });

  it('asks for a slip and an empty weight on arrival', () => {
    expect(wboProblem(form(), false)).toBeNull();
    expect(wboProblem(form({ slip_number: ' ' }), false)?.key).toBe('slip_number');
    expect(wboProblem(form({ empty_weight: '' }), false)?.key).toBe('empty_weight');
    expect(wboProblem(form({ vehicle_no: '12' }), false)?.key).toBe('vehicle_no');
    expect(wboProblem(form({ weight_fully_loaded: 2000 }), false)?.key).toBe('empty_weight');
  });

  it('asks for the outward and the loaded weight before it leaves', () => {
    const loaded = form({ outward_id: 'o1', weight_fully_loaded: 5000 });
    expect(wboProblem(loaded, true, outward)).toBeNull();
    expect(wboProblem({ ...loaded, outward_id: '' }, true)?.key).toBe('outward_id');
    expect(wboProblem({ ...loaded, date: '2026-05-01' }, true, outward)?.key).toBe('date');
    expect(wboProblem({ ...loaded, weight_fully_loaded: 3000 }, true, outward)?.key).toBe('weight_fully_loaded');
    expect(loadedProblem('', 3000)).toMatch(/more than 0/);
  });
});
