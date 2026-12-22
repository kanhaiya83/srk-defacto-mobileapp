import { describe, expect, it } from 'vitest';

import {
  billSums,
  leftToBill,
  outwardBillPayload,
  outwardBillProblem,
  outwardBillTotals,
  outwardBillValues,
  type OutwardBillValues,
} from './outward-bill';
import type { OutwardBillEntry, OutwardEntry } from '@/api/operations-api';

const outward = { _id: 'o', vendor_id: { _id: 'v' }, total_bags: 40, total_weight: 2000 } as unknown as OutwardEntry;
const bill = {
  _id: 'b1',
  company_id: { _id: 'c' },
  party_id: { _id: 'p' },
  bill_no: 'S-1',
  total_bags: 30,
  bill_weight: 1500,
  rate: 100,
  amount: 150000,
  amount_before_gst: 150000,
  cgst: 0,
  sgst: 0,
  igst: 27000,
  net_amount: 177000,
} as unknown as OutwardBillEntry;
const values = (patch: Partial<OutwardBillValues> = {}): OutwardBillValues => ({
  ...outwardBillValues(outward),
  company_id: 'c',
  bill_no: 'S-2',
  rate: 100,
  ...patch,
});

describe('outward bill', () => {
  it('starts with all that was sent, to the buyer it was sent to', () => {
    expect(outwardBillValues(outward)).toMatchObject({ total_bags: 40, bill_weight: 2000, party_id: 'v', tax_rate: 5 });
    expect(outwardBillValues(outward, undefined, [bill])).toMatchObject({ total_bags: 10, bill_weight: 500 });
    expect(leftToBill(outward, [bill], 'b1')).toMatchObject({ bags: 40, billed: 0 });
  });

  it('opens a saved bill with its own GST rate', () => {
    expect(outwardBillValues(outward, bill, [bill])).toMatchObject({
      company_id: 'c',
      party_id: 'p',
      total_bags: 30,
      bill_date: '',
      tax_rate: 18,
    });
  });

  it('works out the money, by the state of the party', () => {
    const priced = values({ dalali: 1000, discount: 50 });
    expect(outwardBillTotals(priced, { state: 'Rajasthan' })).toMatchObject({
      amount: 200000,
      amount_before_gst: 201000,
      cgst: 5025,
      sgst: 5025,
      igst: 0,
      amount_after_gst: 211050,
      net_amount: 211000,
      rate: 100,
    });
    expect(outwardBillTotals(priced, { state: 'Gujarat' })).toMatchObject({ cgst: 0, igst: 10050 });
  });

  it('finds the first thing wrong', () => {
    const wrong = (patch: Partial<OutwardBillValues>) => outwardBillProblem(values(patch), 40)?.key;
    expect(wrong({})).toBeUndefined();
    expect(wrong({ bill_no: ' ' })).toBe('bill_no');
    expect(wrong({ eway_no: '12' })).toBe('eway_no');
    expect(wrong({ company_id: '' })).toBe('company_id');
    expect(wrong({ party_id: '' })).toBe('party_id');
    expect(wrong({ total_bags: 41 })).toBe('total_bags');
    expect(wrong({ bill_weight: '' })).toBe('bill_weight');
  });

  it('sends whole figures and no form-only fields', () => {
    const payload = outwardBillPayload(values({ bill_date: '', labour_exp: '' }), { state: 'RJ' }, 'o');
    expect(payload).toMatchObject({ outward_id: 'o', labour_exp: 0, bill_date: null, net_amount: 210000 });
    expect(payload).not.toHaveProperty('tax_rate');
    expect(billSums([bill, bill])).toEqual({ bags: 60, weight: 3000, amount: 300000, net: 354000 });
  });
});
