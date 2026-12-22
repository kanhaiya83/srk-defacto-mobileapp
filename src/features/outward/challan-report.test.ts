import { describe, expect, it } from 'vitest';

import { outwardExports, outwardReport } from './challan-report';
import type { OutwardBillEntry, OutwardEntry } from '@/api/operations-api';
import type { MasterLookups } from '@/features/operations/lookups';

const named = (kind: string) => (id?: string | null) => (id ? `${kind} ${id}` : '—');
const lookups = {
  raw: { bagTypeConfigs: [{ _id: 'jute', bag_weight: 0.5 }] },
  commodityName: named('commodity'),
  gradeName: named('grade'),
  bagConfigName: named('bag'),
  locationName: named('place'),
  subLocationName: (_: string, id?: string) => (id ? `row ${id}` : '—'),
} as unknown as MasterLookups;

const ledger = {
  commodity_id: 'z',
  grade_id: { _id: 'b', grade_name: 'Bold' },
  bag_type_id: { _id: 'jute' },
  location_id: { _id: 'l' },
};
const outward = {
  _id: 'o',
  outward_no: 7,
  date: '2026-05-01',
  vendor_id: { vendor_name: 'Mehta' },
  company_group_id: { group_name: 'Traders' },
  commodities: [{ commodity_name: 'Zeera' }],
  dispatches: [
    {
      entry_no: 'IS-1',
      source_type: 'INITIAL_STOCK',
      stock_ledger_id: { ...ledger, sub_location_id: '1' },
      bags_dispatched: 60,
      dispatched_weight: 3000,
      rate_per_kg: 200,
    },
    {
      entry_no: 'TR-2',
      source_type: 'TRANSFER',
      stock_ledger_id: ledger,
      bags_dispatched: 40,
      dispatched_weight: 2000,
      rate_per_kg: 100,
    },
  ],
} as unknown as OutwardEntry;
const bills = [
  {
    _id: 'x',
    bill_no: 'S-1',
    bill_date: '2026-05-02',
    company_id: { company_name: 'Alpha' },
    party_id: { vendor_name: 'Mehta' },
    total_bags: 60,
    bill_weight: 3000,
    amount: 900000,
    amount_before_gst: 901000,
    cgst: 22525,
    sgst: 22525,
    amount_after_gst: 946050,
    discount: 50,
    net_amount: 946000,
  },
] as unknown as OutwardBillEntry[];
const truck = (patch = {}) => ({ vehicle_no: 'RJ-19', empty_weight: 3000, weight_fully_loaded: 8070, ...patch }) as any;

describe('outward challan report', () => {
  it('compares the sale with its cost, and the truck with the bills', () => {
    const report = outwardReport(outward, bills, truck(), lookups);
    expect(report.sent).toEqual({ bags: 100, weight: 5000, cost: 800000 });
    expect(report).toMatchObject({ saleValue: 900950, margin: 100950, buyer: 'Mehta', commodities: 'Zeera' });
    expect(report.weights).toEqual({ gross: 5070, bags: 50, net: 5020, billed: 3000, difference: 2020 });
    expect(report.dispatches[0]).toMatchObject({
      source: 'Initial Stock',
      commodity: 'commodity z',
      grade: 'Bold',
      bagType: 'bag jute',
      location: 'place l › row 1',
    });
    expect(report.dispatches[1].location).toBe('place l');
  });

  it('claims no loss before billing, and no difference before weighing', () => {
    const report = outwardReport(outward, [], truck({ weight_fully_loaded: undefined }), lookups);
    expect(report.margin).toBeNull();
    expect(report.weights).toMatchObject({ gross: null, net: null, difference: null, bags: 50 });
    const below = outwardExports(report)['Export report']().sheets[0].section.belowBlocks as any[];
    expect(below[0].rows.at(-1)).toEqual({ label: 'MARGIN', value: '—' });
    expect(below[1].rows[4]).toEqual({ label: 'DIFFERENCE', value: '—' });
  });

  it("exports the web client's four files", () => {
    const made = Object.values(outwardExports(outwardReport(outward, bills, truck(), lookups))).map((make) => make());
    expect(made.map((file) => file.name)).toEqual([
      'outward-7-bill-summary',
      'outward-7-dispatches',
      'outward-7-export-report',
      'outward-7-summary',
    ]);
    const [summary, dispatches, report, final] = made.map((file) => file.sheets[0].section);
    expect(summary.title).toBe('Outward #7 — Bill Summary');
    expect(summary.headers.join('|')).toBe(
      'Sr|Firm Name|Bill No|Bill Date|Party Name|E-Way No|Bags|Bill Wt|Avg Wt|Amount|Avg Rate|Pre GST|Post GST|Discount|Net Amt'
    );
    expect(summary.rows[0]).toEqual([
      1,
      'Alpha',
      'S-1',
      '02/05/2026',
      'Mehta',
      '—',
      60,
      3000,
      50,
      900000,
      300,
      901000,
      946050,
      50,
      946000,
    ]);
    expect(dispatches.headers.join('|')).toBe(
      'Entry No|Source|Commodity|Grade|Bag Type|Location|Bags|Weight|Avg Wt|Cost Rate|Cost Value'
    );
    expect(dispatches.totals).toEqual(['TOTAL', '', '', '', '', '', 100, 5000, '', '', 800000]);
    expect(report.headers.join('|')).toBe(
      'Date|Bill No|Firm|Party|E-Way|Bags|Bill Wt|Avg Wt|Gross Amt|Avg Rate|CGST|SGST|IGST|Post GST|Discount|Net Amt'
    );
    expect(final.rows).toEqual([['#7', 'Mehta', 'Zeera', 100, 5000, 50, 1, 946000]]);
    expect(final.totals).toBeUndefined();
  });
});
