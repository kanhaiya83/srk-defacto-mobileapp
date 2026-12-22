import { describe, expect, it } from 'vitest';

import { cleanPayload, firstValidationError, initialValues } from './form-values';
import { MASTER_CONFIGS } from './registry';

const { vendor, company, grade } = MASTER_CONFIGS;
const warehouse = MASTER_CONFIGS['warehouse-location'];
const bank = MASTER_CONFIGS['vendor-bank'];
const names = () => 'Name';

describe('every master', () => {
  it.each(Object.values(MASTER_CONFIGS))('$key starts, lists and searches from an empty record', (config) => {
    const values = initialValues(config, null);
    expect(Object.keys(values)).toEqual(config.fields.map((field) => field.key));
    const record = { _id: 'x' };
    expect(typeof config.primary(record, names)).toBe('string');
    config.secondary?.(record, names);
    config.cardFields?.(record, names);
    config.badges?.(record);
    config.search(record, names);
    config.sorts?.(names).forEach((sort) => sort.value(record));
  });

  it.each(Object.values(MASTER_CONFIGS).filter((config) => !config.editOnly))(
    '$key refuses to save blank',
    (config) => {
      expect(firstValidationError(config, initialValues(config, null))).not.toBeNull();
    }
  );
});

describe('vendor', () => {
  it('stores the state by name, and reads one stored by code', () => {
    const state = vendor.fields.find((field) => field.key === 'state')!;
    expect(state.options).toContainEqual({ value: 'Rajasthan', label: 'Rajasthan' });
    expect(initialValues(vendor, { state: 'RJ' }).state).toBe('Rajasthan');
    expect(initialValues(vendor, { state: 'Rajasthan' }).state).toBe('Rajasthan');
  });

  it('drops rows left blank', () => {
    const payload = cleanPayload(vendor.fields, {
      ...initialValues(vendor, null),
      email: ['', ' a@b.c '],
      contact_details: [
        { person: '', mobile_no: '' },
        { person: 'Ramu', mobile_no: '' },
      ],
    });
    expect(payload.email).toEqual(['a@b.c']);
    expect(payload.contact_details).toEqual([{ person: 'Ramu', mobile_no: '' }]);
  });
});

describe('warehouse', () => {
  it('needs a name on every sub-location', () => {
    const values = {
      location_name: 'Godown',
      sub_locations: [
        { id: '1', name: 'A' },
        { id: '2', name: ' ' },
      ],
    };
    expect(firstValidationError(warehouse, values)?.key).toBe('sub_locations');
    values.sub_locations[1].name = 'B';
    expect(firstValidationError(warehouse, values)).toBeNull();
  });

  it('gives each new sub-location an id, and keeps the ids already stored', () => {
    const [row] = initialValues(warehouse, null).sub_locations as { id: string }[];
    expect(row.id).toMatch(/\w{10,}/);
    const stored = { location_name: 'G', sub_locations: [{ id: 'keep', name: 'A' }] };
    expect(cleanPayload(warehouse.fields, initialValues(warehouse, stored)).sub_locations).toEqual(
      stored.sub_locations
    );
  });
});

describe('vendor bank', () => {
  it('needs one account with something in it', () => {
    const values = { ...initialValues(bank, null), vendor_id: 'v' };
    expect(firstValidationError(bank, values)?.key).toBe('banks');
    expect(firstValidationError(bank, { ...values, banks: [{ account_no: '1' }] })).toBeNull();
  });
});

describe('company', () => {
  it('writes the slug from the name until the user types one', () => {
    expect(company.derive?.('company_name', { company_name: 'srk Spices  pvt' }, new Set())).toEqual({ slug: 'SSP' });
    expect(company.derive?.('company_name', { company_name: 'SRK' }, new Set(['slug']))).toBeUndefined();
  });

  it('sends null for a number or date that was cleared, so the old value does not stay', () => {
    const payload = cleanPayload(company.fields, initialValues(company, null));
    expect(payload.challan_series).toBeNull();
    expect(payload.date_of_establishment).toBeNull();
  });
});

it('a grade needs a commodity', () => {
  expect(firstValidationError(grade, { grade_name: 'A', commodity_id: '' })).toEqual({
    key: 'commodity_id',
    message: 'Commodity is required',
  });
});
