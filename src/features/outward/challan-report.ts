import { commodityNames } from './sale-order';
import type { OutwardBillEntry, OutwardEntry, OutwardWeighBridgeEntry } from '@/api/operations-api';
import { sheetSection, type SheetColumn } from '@/features/export/section';
import type { ExcelExport } from '@/features/export/use-export';
import { ratio } from '@/features/operations/challan-report';
import type { MasterLookups } from '@/features/operations/lookups';
import { EM_DASH, refId, refLabel } from '@/lib/format';
import { fmtISTDate } from '@/lib/ist-date';
import { saleMargin, saleValueBeforeGst } from '@/lib/margin';
import { stockSourceLabel } from '@/lib/stock-source';

const TOTALS = [
  'total_bags',
  'bill_weight',
  'amount',
  'amount_before_gst',
  'cgst',
  'sgst',
  'igst',
  'amount_after_gst',
  'discount',
  'net_amount',
] as const satisfies (keyof OutwardBillEntry)[];

export const firmOf = (bill: OutwardBillEntry) => refLabel(bill.company_id, 'company_name');
export const partyOf = (bill: OutwardBillEntry) => refLabel(bill.party_id, 'vendor_name');

type Lookups = Pick<
  MasterLookups,
  'commodityName' | 'gradeName' | 'bagConfigName' | 'locationName' | 'subLocationName'
> & { raw: Pick<MasterLookups['raw'], 'bagTypeConfigs'> };

/** Each stock entry on the truck, with what it cost. */
const dispatchesOf = (outward: OutwardEntry, lookups: Lookups) =>
  outward.dispatches.map((row, index) => {
    const ledger = row.stock_ledger_id ?? {};
    const bagType = refId(ledger.bag_type_id);
    const location = refId(ledger.location_id);
    const place = lookups.subLocationName(location, ledger.sub_location_id);
    const weight = Number(row.dispatched_weight) || 0;
    const costRate = Number(row.rate_per_kg) || 0;
    return {
      key: row._id ?? String(index),
      entryNo: String(row.entry_no || ledger.entry_no || EM_DASH),
      source: stockSourceLabel(row.source_type),
      commodity: ledger.commodity_id?.commodity_name ?? lookups.commodityName(refId(ledger.commodity_id)),
      grade: ledger.grade_id?.grade_name ?? lookups.gradeName(refId(ledger.grade_id)),
      bagType: lookups.bagConfigName(bagType),
      emptyBag: Number(lookups.raw.bagTypeConfigs.find((config) => config._id === bagType)?.bag_weight) || 0,
      location: [lookups.locationName(location), place === EM_DASH ? '' : place].filter(Boolean).join(' › '),
      bags: Number(row.bags_dispatched) || 0,
      weight,
      costRate,
      cost: weight * costRate,
    };
  });

export type ReportDispatch = ReturnType<typeof dispatchesOf>[number];

/** The figures of one outward: its bills, what its stock cost, and the truck's weight check. */
export function outwardReport(
  outward: OutwardEntry,
  bills: OutwardBillEntry[],
  truck: OutwardWeighBridgeEntry | undefined,
  lookups: Lookups
) {
  const dispatches = dispatchesOf(outward, lookups);
  const sum = (value: (row: ReportDispatch) => number) => dispatches.reduce((total, row) => total + value(row), 0);
  const sent = { bags: sum((row) => row.bags), weight: sum((row) => row.weight), cost: sum((row) => row.cost) };
  const totals = Object.fromEntries(
    TOTALS.map((key) => [key, bills.reduce((total, bill) => total + (Number(bill[key]) || 0), 0)])
  ) as Record<(typeof TOTALS)[number], number>;

  // Until the truck is weighed both ways there is nothing to compare.
  const loaded = Number(truck?.weight_fully_loaded) || 0;
  const empty = Number(truck?.empty_weight) || 0;
  const gross = loaded > 0 && empty > 0 ? loaded - empty : null;
  const bags = sum((row) => row.bags * row.emptyBag);
  const net = gross === null ? null : gross - bags;

  return {
    outward,
    bills,
    truck,
    dispatches,
    sent,
    totals,
    number: `#${outward.outward_no}`,
    buyer: refLabel(outward.vendor_id, 'vendor_name'),
    group: refLabel(outward.company_group_id, 'group_name'),
    commodities: commodityNames(outward),
    saleValue: saleValueBeforeGst(bills),
    /** Null until something is billed. */
    margin: saleMargin(bills, sent.cost),
    weights: {
      gross,
      bags,
      net,
      billed: totals.bill_weight,
      difference: net === null ? null : net - totals.bill_weight,
    },
  };
}

export type OutwardReport = ReturnType<typeof outwardReport>;

/** The report's four spreadsheets, as the web client exports them. */
export function outwardExports(report: OutwardReport): Record<string, () => ExcelExport> {
  const { outward, bills, truck, dispatches, sent, totals, weights } = report;

  const info = [
    { label: 'Outward No', value: report.number },
    { label: 'Date', value: fmtISTDate(outward.date) },
    { label: 'Buyer', value: report.buyer },
    { label: 'Company Group', value: report.group },
    { label: 'Vehicle No', value: truck?.vehicle_no || EM_DASH },
    { label: 'Driver', value: truck?.driver_name || EM_DASH },
  ];
  const reconciliation = {
    title: 'Weight Reconciliation',
    rows: [
      { label: 'BADA KATA WEIGHT', value: weights.gross ?? EM_DASH },
      { label: 'LESS BARDANA', value: weights.bags },
      { label: 'KATA NET WEIGHT', value: weights.net ?? EM_DASH },
      { label: 'TOTAL BILL WEIGHT', value: weights.billed },
      { label: 'DIFFERENCE', value: weights.difference ?? EM_DASH },
      { label: 'BUYER', value: report.buyer },
      { label: 'VEHICLE NO.', value: truck?.vehicle_no || EM_DASH },
    ],
  };

  type Column = SheetColumn<OutwardBillEntry>;
  const text = (label: string, value: Column['value'], width = 14): Column => ({ label, value, width });
  const figure = (label: string, key: (typeof TOTALS)[number], width = 14): Column => ({
    label,
    value: (bill) => bill[key],
    total: totals[key],
    number: true,
    width,
  });
  const each = (label: string, value: (bill: OutwardBillEntry) => number): Column => ({
    label,
    value,
    number: true,
    width: 10,
  });
  const avgWeight = each('Avg Wt', (bill) => ratio(bill.bill_weight, bill.total_bags));
  const avgRate = each('Avg Rate', (bill) => ratio(bill.amount, bill.bill_weight));
  const billNo = text('Bill No', (bill) => bill.bill_no);
  const quantity = [figure('Bags', 'total_bags', 8), figure('Bill Wt', 'bill_weight', 12), avgWeight];
  const settled = [
    figure('Post GST', 'amount_after_gst'),
    figure('Discount', 'discount', 12),
    figure('Net Amt', 'net_amount'),
  ];

  const one =
    (file: string, title: string, rest: Omit<Parameters<typeof sheetSection<any>>[0], 'title' | 'info'>) => () => ({
      name: `outward-${outward.outward_no}-${file}`,
      sheets: [
        { name: 'Report', section: sheetSection<any>({ title: `Outward ${report.number} — ${title}`, info, ...rest }) },
      ],
    });

  return {
    'Bill summary': one('bill-summary', 'Bill Summary', {
      columns: [
        text('Sr', (_, index) => index + 1, 8),
        text('Firm Name', firmOf, 22),
        billNo,
        text('Bill Date', (bill) => fmtISTDate(bill.bill_date), 12),
        text('Party Name', partyOf, 22),
        text('E-Way No', (bill) => bill.eway_no || EM_DASH),
        ...quantity,
        figure('Amount', 'amount'),
        avgRate,
        figure('Pre GST', 'amount_before_gst'),
        ...settled,
      ],
      rows: bills,
      totals: true,
    }),
    'Dispatch-wise': one('dispatches', 'Dispatch-wise', {
      columns: [
        { label: 'Entry No', value: (row) => row.entryNo, width: 12 },
        { label: 'Source', value: (row) => row.source, width: 14 },
        { label: 'Commodity', value: (row) => row.commodity },
        { label: 'Grade', value: (row) => row.grade, width: 12 },
        { label: 'Bag Type', value: (row) => row.bagType, width: 18 },
        { label: 'Location', value: (row) => row.location, width: 22 },
        { label: 'Bags', value: (row) => row.bags, total: sent.bags, number: true, width: 8 },
        { label: 'Weight', value: (row) => row.weight, total: sent.weight, number: true, width: 12 },
        { label: 'Avg Wt', value: (row) => ratio(row.weight, row.bags), number: true, width: 10 },
        { label: 'Cost Rate', value: (row) => row.costRate, number: true, width: 10 },
        { label: 'Cost Value', value: (row) => row.cost, total: sent.cost, number: true, width: 14 },
      ] satisfies SheetColumn<ReportDispatch>[],
      rows: dispatches,
      totals: true,
    }),
    'Export report': one('export-report', 'Export Report', {
      columns: [
        text('Date', (bill) => fmtISTDate(bill.bill_date), 12),
        billNo,
        text('Firm', firmOf, 22),
        text('Party', partyOf, 22),
        text('E-Way', (bill) => bill.eway_no || EM_DASH),
        ...quantity,
        figure('Gross Amt', 'amount'),
        avgRate,
        figure('CGST', 'cgst'),
        figure('SGST', 'sgst'),
        figure('IGST', 'igst'),
        ...settled,
      ],
      rows: bills,
      totals: true,
      belowBlocks: [
        {
          title: 'Cost Summary',
          rows: [
            { label: 'DISPATCHED BAGS', value: sent.bags },
            { label: 'DISPATCHED WEIGHT', value: sent.weight },
            { label: 'COST VALUE (stock basis)', value: sent.cost },
            { label: 'SALE VALUE (before GST, less discount)', value: report.saleValue },
            { label: 'MARGIN', value: report.margin ?? EM_DASH },
          ],
        },
        reconciliation,
      ],
    }),
    'Outward summary (final)': one('summary', 'Summary (Final)', {
      columns: [
        { label: 'Outward No', value: () => report.number, width: 12 },
        { label: 'Buyer', value: () => report.buyer, width: 22 },
        { label: 'Commodities', value: () => report.commodities, width: 22 },
        { label: 'Bags', value: () => sent.bags, number: true, width: 8 },
        { label: 'Weight', value: () => sent.weight, number: true, width: 12 },
        { label: 'Avg Wt', value: () => ratio(sent.weight, sent.bags), number: true, width: 10 },
        { label: 'Bills', value: () => bills.length, number: true, width: 8 },
        { label: 'Net Amount', value: () => totals.net_amount, number: true, width: 14 },
      ],
      rows: [report],
      belowBlocks: [reconciliation],
    }),
  };
}
