import { describe, expect, it } from 'vitest';

import { billPayload, billProblem, billTotals, billValues, type BillValues } from './bill-form';
import type { BillEntry } from '@/api/operations-api';

const first = { commodity_id: 'zeera', grade_id: 'bold' };
const filled = (patch: Partial<BillValues> = {}): BillValues => ({
  ...billValues(undefined, first),
  bill_no: 'A-1',
  company_id: 'c',
  party_id: 'p',
  total_bags: 60,
  bill_weight: 3000,
  amount: 600000,
  ...patch,
});
const problem = (patch: Partial<BillValues>, left = 60) => billProblem(filled(patch), left)?.key;

describe('purchase bill', () => {
  it('starts blank on the first grade, at the usual GST rate', () => {
    expect(billValues(undefined, first)).toMatchObject({ ...first, total_bags: '', bill_no: '', tax_rate: 5 });
  });

  it('opens a saved bill with the GST rate it was made with', () => {
    const bill = { bill_date: '2026-05-01T18:30:00.000Z', amount_before_gst: 1000, igst: 180, discount: 0 };
    expect(billValues(bill as unknown as BillEntry)).toMatchObject({
      bill_date: '2026-05-02',
      tax_rate: 18,
      discount: '',
    });
  });

  it('finds the first thing wrong', () => {
    expect(problem({})).toBeUndefined();
    expect(problem({ bill_no: ' ' })).toBe('bill_no');
    expect(problem({ eway_no: '123' })).toBe('eway_no');
    expect(problem({ eway_no: '123456789012' })).toBeUndefined();
    expect(problem({ company_id: '' })).toBe('company_id');
    expect(problem({ party_id: '' })).toBe('party_id');
    expect(problem({ total_bags: '' })).toBe('total_bags');
    expect(problem({}, 59)).toBe('total_bags');
    expect(problem({ adjustment_bags: -60 })).toBe('adjustment_bags');
    expect(problem({ adjustment_weight: -3001 })).toBe('adjustment_weight');
  });

  it('taxes the goods and every expense, split by the party state', () => {
    const values = filled({ mandi_tax: 1000, discount: 0.4 });
    expect(billTotals(values, { state: 'Rajasthan' })).toMatchObject({
      rate: 200,
      amount_before_gst: 601000,
      cgst: 15025,
      sgst: 15025,
      igst: 0,
      net_amount: 631050,
    });
    expect(billTotals(values, { state: 'Gujarat' })).toMatchObject({ cgst: 0, sgst: 0, igst: 30050 });
  });

  it('sends blanks as zero, with the totals', () => {
    const payload = billPayload(filled({ bill_no: ' A-1 ' }), { state: 'RJ' }, { grn_id: 'g', bill_number: 3 });
    expect(payload).toMatchObject({ grn_id: 'g', bill_number: 3, bill_no: 'A-1', dalali: 0, net_amount: 630000 });
    expect(payload).not.toHaveProperty('tax_rate');
  });
});
