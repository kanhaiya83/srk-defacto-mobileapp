import { describe, expect, it } from 'vitest';

import {
  challanDetailsError,
  challanFigures,
  emptyChallanDetails,
  toChallanHeader,
  type ChallanDetailsValues,
} from './challan-details';
import { bagWeightOf, destinationOf, differenceTone, itemsOf, placeOf, sourcesOf, transferProblem } from './transfer';

const entry = { entryNo: 'IS-1-1', left: { bags: 10, weight: 500 } };

describe('transferProblem', () => {
  it('lets part of an entry go, and all of it', () => {
    expect(transferProblem(entry, { bags: 4, weight: 200 })).toBeNull();
    expect(transferProblem(entry, { bags: 10, weight: 500 })).toBeNull();
  });
  it('keeps bags and weight together', () => {
    expect(transferProblem(entry, { bags: 10, weight: 480 })).toMatch(/must move all 500 kg/);
    expect(transferProblem(entry, { bags: 4, weight: 500 })).toMatch(/6 bags would stay with none/);
    expect(transferProblem(entry, { bags: 4, weight: 0 })).toMatch(/above 0/);
  });
});

describe('a challan', () => {
  const location = { _id: 'l', location_name: 'Alpha', sub_locations: [{ id: 'a1', name: 'Row 1' }] };
  const row = (patch: object = {}) => ({
    status: 'ACTIVE',
    from_location_id: location,
    from_sub_location_id: 'a1',
    from_stock_ledger_id: { commodity_id: { commodity_name: 'Zeera' }, grade_id: { grade_name: 'Bold' } },
    ...patch,
  });
  const challan = {
    to_company_group_id: { group_name: 'Traders' },
    to_location_id: location,
    to_sub_location_id: 'gone',
    transfers: [row(), row(), row({ status: 'CANCELLED', from_stock_ledger_id: null })],
  } as any;

  it('names its places, goods and owner', () => {
    expect(placeOf(location, 'a1')).toBe('Alpha › Row 1');
    expect(placeOf(null)).toBe('—');
    expect(sourcesOf(challan)).toBe('Alpha › Row 1');
    expect(itemsOf(challan)).toBe('Zeera Bold');
    expect(destinationOf(challan)).toBe('Traders (group), Alpha › gone');
    expect(destinationOf({ ...challan, to_company_id: { company_name: 'Alpha Co' } })).toMatch(/^Alpha Co,/);
  });
  it('takes ten grams for no difference', () => {
    expect([null, 0.01, -5, 5].map(differenceTone)).toEqual(['default', 'default', 'danger', 'warning']);
  });
  it('weighs the empty bags', () => {
    const entries = [
      { _id: 'a', bag_type_id: { _id: 'c', bag_weight: 1.5 } },
      { _id: 'b', bag_type_id: 'c2' },
    ];
    const rows = [
      { ledger: 'a', bags: 10 },
      { ledger: 'b', bags: 2 },
    ];
    expect(bagWeightOf(rows, entries, [{ _id: 'c2', bag_weight: 1 }])).toBe(17);
  });
});

describe('challan details', () => {
  const weighed: ChallanDetailsValues = {
    ...emptyChallanDetails(),
    weigh_bridge_id: 'w',
    slip_number: '7',
    weight_fully_loaded: '1600',
    empty_weight: '1000',
  };
  it('asks for the weigh bridge figures unless the truck was not weighed', () => {
    expect(challanDetailsError(weighed)).toBeNull();
    expect(challanDetailsError(emptyChallanDetails())?.[0]).toBe('weigh_bridge_id');
    expect(challanDetailsError({ ...weighed, slip_number: ' ' })?.[0]).toBe('slip_number');
    expect(challanDetailsError({ ...weighed, empty_weight: '1600' })?.[0]).toBe('empty_weight');
    expect(challanDetailsError({ ...emptyChallanDetails(), no_weighbridge: true })).toBeNull();
    expect(challanDetailsError({ ...weighed, no_weighbridge: true, less_bardana: '-1' })?.[0]).toBe('less_bardana');
  });
  it('compares the weighed net with the rows', () => {
    expect(challanFigures(weighed, 580, 10)).toEqual({ bardana: 10, kanta: 600, net: 590, difference: 10 });
    expect(challanFigures({ ...weighed, less_bardana: '0' }, 580, 10).net).toBe(600);
    expect(challanFigures({ ...weighed, no_weighbridge: true }, 580, 10).difference).toBeNull();
  });
  it('leaves blank bardana to the server, and drops weights that were not taken', () => {
    expect(toChallanHeader(weighed)).toMatchObject({ less_bardana: null, weight_fully_loaded: 1600 });
    expect(toChallanHeader({ ...weighed, no_weighbridge: true }).weight_fully_loaded).toBeUndefined();
  });
});
