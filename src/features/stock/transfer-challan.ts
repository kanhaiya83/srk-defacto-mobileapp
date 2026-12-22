import {
  challanNo,
  commodityOf,
  destinationOf,
  entryNoOf,
  gradeOf,
  itemsOf,
  placeOf,
  sourcesOf,
  transferNo,
} from './transfer';
import type { TransferChallan } from '@/api/operations-api';
import { sheetSection } from '@/features/export/section';
import type { ExcelExport } from '@/features/export/use-export';
import { details, facts, markup, table, type PrintDocument } from '@/features/print/html';
import type { DayRange } from '@/lib/date-range';
import { formatNumber, refId, refLabel } from '@/lib/format';
import { fmtISTDate } from '@/lib/ist-date';

const statusOf = (row: { status: 'ACTIVE' | 'CANCELLED' }) => (row.status === 'ACTIVE' ? 'Active' : 'Cancelled');

/** The slip's weight box: what the weigh bridge found, against what the rows say. */
export function weighBridgeRows(challan: TransferChallan): { label: string; value: string }[] {
  const { totals } = challan;
  const weighed = !challan.no_weighbridge;
  const kg = (value?: number | null) => (value === null || value === undefined ? '—' : `${formatNumber(value)} kg`);
  return [
    { label: 'Weigh bridge', value: weighed ? refLabel(challan.weigh_bridge_id, 'name') : 'Not weighed' },
    { label: 'Slip no', value: (weighed && challan.slip_number) || '—' },
    { label: 'Loaded truck weight', value: weighed ? kg(challan.weight_fully_loaded) : '—' },
    { label: 'Empty truck weight', value: weighed ? kg(challan.empty_weight) : '—' },
    { label: 'Dharam kanta weight', value: kg(totals.kanta_weight) },
    {
      label: `Less bardana${(challan.less_bardana ?? null) === null ? ' (auto)' : ''}`,
      value: kg(totals.less_bardana),
    },
    { label: 'Net', value: kg(totals.net_weight) },
    { label: 'Sheet weight', value: kg(totals.sheet_weight) },
    { label: 'Difference', value: kg(totals.difference) },
  ];
}

/** Totals over a list of challans. Averages come from the sums, not from averages. */
export function challanTotals(challans: TransferChallan[]) {
  const sum = (of: (challan: TransferChallan) => number | null) =>
    challans.reduce((total, challan) => total + (of(challan) ?? 0), 0);
  const bags = sum(({ totals }) => totals.bags);
  const weight = sum(({ totals }) => totals.sheet_weight);
  const amount = sum(({ totals }) => totals.amount);
  return {
    bags,
    weight,
    amount,
    avgWeight: bags > 0 ? weight / bags : 0,
    avgRate: weight > 0 ? amount / weight : 0,
    net: sum(({ totals }) => totals.net_weight),
    difference: sum(({ totals }) => totals.difference),
  };
}

export function challanListExcel(challans: TransferChallan[], range: DayRange | null): ExcelExport {
  const totals = challanTotals(challans);
  return {
    name: `Transfer-Challans${range ? `-${range.from}-to-${range.to}` : ''}`,
    sheets: [
      {
        name: 'Report',
        section: sheetSection({
          title: 'Transfer Challan Report',
          rows: challans,
          totals: true,
          columns: [
            { label: 'Challan', value: challanNo, total: 'Total' },
            { label: 'Book No', value: (row) => row.book_no || '' },
            { label: 'Date', value: (row) => fmtISTDate(row.date) },
            { label: 'Vehicle', value: (row) => row.vehicle_no || '' },
            { label: 'Driver', value: (row) => row.driver_name || '' },
            { label: 'Items', value: itemsOf, width: 28 },
            { label: 'From', value: sourcesOf, width: 28 },
            { label: 'To', value: destinationOf, width: 32 },
            { label: 'Bags', value: (row) => row.totals.bags, total: totals.bags },
            { label: 'Sheet Wt (kg)', value: (row) => row.totals.sheet_weight, number: true, total: totals.weight },
            { label: 'Avg Wt (kg)', value: (row) => row.totals.avg_weight, number: true, total: totals.avgWeight },
            { label: 'Avg Rate (₹/kg)', value: (row) => row.totals.avg_rate, number: true, total: totals.avgRate },
            {
              label: 'Kanta Net (kg)',
              value: (row) => row.totals.net_weight ?? 'Not weighed',
              number: true,
              total: totals.net,
            },
            {
              label: 'Difference (kg)',
              value: (row) => row.totals.difference ?? '',
              number: true,
              total: totals.difference,
            },
            { label: 'Status', value: statusOf },
          ],
        }),
      },
    ],
  };
}

const infoOf = (challan: TransferChallan): [string, string][] => [
  ['Date', fmtISTDate(challan.date)],
  ['From', sourcesOf(challan)],
  ['To', destinationOf(challan)],
  ['Truck No', challan.vehicle_no || ''],
  ['Driver', [challan.driver_name, challan.mobile_no].filter(Boolean).join(' · ')],
  ['E-way No', challan.eway_no || ''],
  ['Transportation', challan.transporter || ''],
  ['Bilty No', challan.bilty_no || ''],
];

export function challanExcel(challan: TransferChallan): ExcelExport {
  const { totals } = challan;
  return {
    name: challanNo(challan),
    sheets: [
      {
        name: challanNo(challan),
        section: sheetSection({
          title: `Inter-Transfer ${challanNo(challan)}${challan.book_no ? ` (Book ${challan.book_no})` : ''}`,
          info: infoOf(challan).map(([label, value]) => ({ label, value })),
          rows: challan.transfers,
          totals: true,
          columns: [
            { label: 'Transfer', value: transferNo, total: 'Total (active)' },
            { label: 'Item', value: commodityOf },
            { label: 'Grade', value: gradeOf },
            { label: 'Source Entry', value: (row) => entryNoOf(row.from_stock_ledger_id) },
            { label: 'From', value: (row) => placeOf(row.from_location_id, row.from_sub_location_id), width: 28 },
            { label: 'New Entry', value: (row) => entryNoOf(row.to_stock_ledger_id) },
            { label: 'Bags', value: (row) => row.bags, total: totals.bags },
            { label: 'Weight (kg)', value: (row) => row.weight, number: true, total: totals.sheet_weight },
            { label: 'Avg Wt (kg)', value: (row) => row.avg_weight ?? '', number: true, total: totals.avg_weight },
            { label: 'Avg Rate (₹/kg)', value: (row) => row.avg_rate ?? '', number: true, total: totals.avg_rate },
            { label: 'Status', value: statusOf },
          ],
          belowBlocks: [{ title: 'Weigh Bridge', rows: weighBridgeRows(challan) }],
        }),
      },
    ],
  };
}

/** The inter-transfer slip on paper. Cancelled rows are named as such and left out of the total. */
export function challanDocument(challan: TransferChallan): PrintDocument {
  const { totals } = challan;
  return {
    title: challanNo(challan),
    landscape: true,
    body: markup`
      <header>
        <div>
          <h1>INTER-TRANSFER</h1>
          ${challan.book_no && markup`<div>Book No: <b>${challan.book_no}</b></div>`}
        </div>
        <div class="right">
          <h1>${challanNo(challan)}</h1>
          <div>Date: <b>${fmtISTDate(challan.date)}</b></div>
          ${challan.status === 'CANCELLED' && markup`<div><b>All transfers cancelled</b></div>`}
        </div>
      </header>
      ${details(infoOf(challan).slice(1))}
      <h2>Stock</h2>
      ${table(
        [
          { label: 'Transfer' },
          { label: 'Item' },
          { label: 'Grade' },
          { label: 'Source entry' },
          { label: 'From' },
          { label: 'New entry' },
          { label: 'Bags', number: true },
          { label: 'Weight (kg)', number: true },
          { label: 'Avg wt (kg)', number: true },
          { label: 'Avg rate (₹/kg)', number: true },
          { label: 'Status' },
        ],
        challan.transfers.map((row) => [
          transferNo(row),
          commodityOf(row),
          gradeOf(row),
          entryNoOf(row.from_stock_ledger_id),
          placeOf(row.from_location_id, row.from_sub_location_id),
          entryNoOf(row.to_stock_ledger_id),
          formatNumber(row.bags),
          formatNumber(row.weight, 2),
          formatNumber(row.avg_weight, 2),
          formatNumber(row.avg_rate, 2),
          statusOf(row),
        ]),
        [
          'Total (active)',
          '',
          '',
          '',
          '',
          '',
          formatNumber(totals.bags),
          formatNumber(totals.sheet_weight, 2),
          formatNumber(totals.avg_weight, 2),
          formatNumber(totals.avg_rate, 2),
          '',
        ]
      )}
      <h2>Weigh bridge</h2>
      ${facts(weighBridgeRows(challan).map(({ label, value }) => [label, value]))}
      ${challan.remarks && markup`<p><b>Remarks:</b> ${challan.remarks}</p>`}
    `,
  };
}

export const goesTo = (challan: TransferChallan) => ({
  group: refId(challan.to_company_group_id),
  location: refId(challan.to_location_id),
});
