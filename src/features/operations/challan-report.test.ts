import { describe, expect, it } from 'vitest';

import { challanExports, challanReport, costSummary } from './challan-report';
import type { InwardView } from './inward-view';
import type { MasterLookups } from './lookups';
import type { InwardEntry } from '@/api/operations-api';

const named = (kind: string) => (id?: string | null) => (id ? `${kind} ${id}` : '—');
const lookups = {
  raw: { bagTypeConfigs: [{ _id: 'jute', bag_weight: 0.9 }] },
  vendorName: named('vendor'),
  companyName: named('company'),
  locationName: named('place'),
  sourceLocationName: named('source'),
  subLocationName: (_: string, id?: string) => (id ? `row ${id}` : '—'),
} as unknown as MasterLookups;

const bill = (patch: object) => ({
  _id: 'b1',
  bill_no: 'A-1',
  bill_date: '2026-05-01',
  company_id: 'c',
  party_id: 'v',
  total_bags: 60,
  bill_weight: 3000,
  amount: 300000,
  amount_before_gst: 303000,
  cgst: 7575,
  sgst: 7575,
  igst: 0,
  amount_after_gst: 318150,
  discount: 150,
  net_amount: 318000,
  ...patch,
});
const grn = { _id: 'g', grn_id: '7', entries: [{ bag_type_id: 'jute', bags_used: 100 }] };
const view = (wbi: object = {}) =>
  ({
    inward: { _id: 'i1', entry_no: '1/26' },
    grn,
    wbi: { vehicle_no: 'RJ 14', weight_fully_loaded: 8000, empty_weight: 3000, source_location_id: 's', ...wbi },
    item: { location_id: 'l', sub_location_id: '1' },
    bills: [bill({}), bill({ _id: 'b2', total_bags: 20, bill_weight: 1000, amount: 90000, amount_before_gst: 90000 })],
    company: 'Alpha',
    commodity: 'Zeera',
    grade: 'Bold',
    bagType: 'Jute-50kg',
  }) as unknown as InwardView;
const inwards = [
  { grn_id: 'g', bill_entry_ids: [bill({}), bill({ _id: 'b2', bill_weight: 1000 })] },
  { grn_id: 'g', bill_entry_ids: [bill({}), bill({ _id: 'b3', bill_weight: 500 })] },
  { grn_id: 'other', bill_entry_ids: [bill({ _id: 'b9' })] },
] as unknown as InwardEntry[];

describe('challan report', () => {
  it("adds up this inward's bills, and checks the weight of the whole truck", () => {
    const report = challanReport(view(), inwards, lookups);
    expect(report).toMatchObject({ grnLabel: 'GRN-7', place: 'place l / row 1', source: 'source s' });
    expect(report.totals).toMatchObject({ total_bags: 80, bill_weight: 4000, amount_before_gst: 393000 });
    // A bill shared by two inwards counts once.
    expect(report.weights).toEqual({ gross: 5000, bags: 90, net: 4910, billed: 4500, difference: 410 });
  });

  it('has nothing to compare when the truck was not weighed', () => {
    const { weights } = challanReport(view({ no_weighbridge: true }), inwards, lookups);
    expect(weights).toMatchObject({ net: 0, difference: 0 });
  });

  it('rates each stage of the cost per kilo', () => {
    const [, , amounts, rates] = costSummary(challanReport(view(), inwards, lookups));
    expect(amounts.values).toEqual([390000, 393000, 636300]);
    expect(rates.values).toEqual([97.5, 98.25, 159.075]);
  });

  it('exports the four spreadsheets with matching columns, rows and totals', () => {
    const files = Object.values(challanExports(challanReport(view(), inwards, lookups), lookups)).map((make) => make());
    expect(files.map(({ name }) => name)).toEqual([
      'Challan-1/26-GRN-Summary',
      'Challan-1/26-Firm-Challan',
      'Challan-1/26-Export-Report',
      'Challan-1/26-GRN-Summary-Final',
    ]);
    const sections = files.map(({ sheets }) => sheets[0].section);
    expect(sections.map(({ headers }) => headers.length)).toEqual([16, 14, 21, 12]);
    for (const { headers, rows, totals } of sections) {
      for (const row of rows) expect(row).toHaveLength(headers.length);
      if (totals) expect(totals).toHaveLength(headers.length);
    }
    const [summary] = sections;
    expect(summary.rows[0].slice(0, 9)).toEqual([1, 'company c', 'A-1', '01/05/2026', 'vendor v', '—', 60, 3000, 50]);
    expect(summary.totals?.slice(0, 9)).toEqual(['TOTAL', '', '', '', '', '', 80, 4000, 50]);
  });
});
