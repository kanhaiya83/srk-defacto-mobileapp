import { billCompany, type InwardBill, type InwardView } from './inward-view';
import type { MasterLookups } from './lookups';
import type { BillEntry, InwardEntry } from '@/api/operations-api';
import { sheetSection, type SheetColumn } from '@/features/export/section';
import type { ExcelExport } from '@/features/export/use-export';
import { EM_DASH, refId } from '@/lib/format';
import { fmtISTDate } from '@/lib/ist-date';

export const ratio = (a: number, b: number) => (b ? a / b : 0);

/** What the report calls payable: the net amount less the discount, as the web client's report has it. */
export const payableOf = (bill: Pick<BillEntry, 'net_amount' | 'discount'>) =>
  (bill.net_amount || 0) - (bill.discount || 0);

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
] as const satisfies (keyof BillEntry)[];

export interface ChallanReport {
  view: InwardView;
  number: string;
  grnLabel: string;
  source: string;
  place: string;
  totals: Record<(typeof TOTALS)[number], number>;
  weights: { gross: number; bags: number; net: number; billed: number; difference: number };
}

/** The figures of one inward's challan report, and the weight check of its whole truck. */
export function challanReport(view: InwardView, inwards: InwardEntry[], lookups: MasterLookups): ChallanReport {
  const { grn, wbi, item, bills, inward } = view;
  const totals = Object.fromEntries(
    TOTALS.map((key) => [key, bills.reduce((sum, bill) => sum + (Number(bill[key]) || 0), 0)])
  ) as ChallanReport['totals'];

  // Every bill of the truck once, whole, however many inwards it was shared over.
  const truckBills = new Map<string, BillEntry>();
  for (const other of inwards) {
    if (!grn || refId(other.grn_id ?? other.grn) !== grn._id) continue;
    for (const bill of (other.bill_entry_ids ?? []) as unknown as (BillEntry | null)[]) {
      if (bill?._id) truckBills.set(bill._id, bill);
    }
  }
  const billed = [...truckBills.values()].reduce((sum, bill) => sum + (Number(bill.bill_weight) || 0), 0);

  const gross = (wbi?.weight_fully_loaded || 0) - (wbi?.empty_weight || 0);
  const bags = (grn?.entries ?? []).reduce((sum, line) => {
    const config = lookups.raw.bagTypeConfigs.find((entry) => entry._id === refId(line.bag_type_id));
    return sum + (line.bags_used || 0) * (Number(config?.bag_weight) || 0);
  }, 0);
  // Without a weigh bridge nothing was weighed, so there is nothing to compare.
  const net = wbi?.no_weighbridge ? 0 : gross - bags;

  const location = lookups.locationName(item?.location_id);
  const row = lookups.subLocationName(item?.location_id, item?.sub_location_id);
  return {
    view,
    number: inward.entry_no,
    grnLabel: grn?.grn_id ? `GRN-${grn.grn_id}` : EM_DASH,
    source: lookups.sourceLocationName(wbi?.source_location_id),
    place: row === EM_DASH ? location : `${location} / ${row}`,
    totals,
    weights: { gross, bags, net, billed, difference: wbi?.no_weighbridge ? 0 : net - billed },
  };
}

type Column = SheetColumn<InwardBill>;

/** The report's four spreadsheets, as the web client exports them. */
export function challanExports(report: ChallanReport, lookups: MasterLookups): Record<string, () => ExcelExport> {
  const { view, number, grnLabel, totals, weights } = report;
  const { bills } = view;
  const figure = (label: string, value: (bill: InwardBill) => number, total: number, width = 14): Column => ({
    label,
    value,
    total,
    number: true,
    width,
  });
  const text = (label: string, value: Column['value'], width = 14): Column => ({ label, value, width });

  const goods = [
    figure('Bags', (bill) => bill.total_bags, totals.total_bags, 8),
    figure('Bill Wt', (bill) => bill.bill_weight, totals.bill_weight, 12),
    figure(
      'Avg Wt',
      (bill) => ratio(bill.bill_weight, bill.total_bags),
      ratio(totals.bill_weight, totals.total_bags),
      10
    ),
  ];
  const cost = [
    figure('Amt (Before Exp)', (bill) => bill.amount, totals.amount),
    figure(
      'Avg Rate (Before Exp)',
      (bill) => ratio(bill.amount, bill.bill_weight),
      ratio(totals.amount, totals.bill_weight)
    ),
    figure('Total Cost (Pre-GST)', (bill) => bill.amount_before_gst, totals.amount_before_gst, 16),
    figure(
      'Avg Rate (Pre-GST)',
      (bill) => ratio(bill.amount_before_gst, bill.bill_weight),
      ratio(totals.amount_before_gst, totals.bill_weight)
    ),
  ];
  const settled = [
    figure('Amt Post GST', (bill) => bill.amount_after_gst, totals.amount_after_gst),
    figure('Discount', (bill) => bill.discount, totals.discount, 12),
    figure('Net Amt', (bill) => bill.net_amount, totals.net_amount),
  ];
  const billNo = text('Bill No', (bill) => bill.bill_no);
  const billDate = (label: string) => text(label, (bill) => fmtISTDate(bill.bill_date), 12);
  const partyName = text('Party Name', (bill) => lookups.vendorName(bill.party_id), 22);
  const eway = text('E-Way No', (bill) => bill.eway_no || EM_DASH);
  const item = text('Item Name', () => view.commodity, 18);
  const grade = text('Grade', () => view.grade, 12);

  const company = { label: 'Company', value: view.company };
  const reconciliation = [
    { label: 'BADA KATA WEIGHT', value: weights.gross },
    { label: 'LESS BARDANA', value: weights.bags },
    { label: 'KATA NET WEIGHT', value: weights.net },
    { label: 'TOTAL BILL WEIGHT(all bills across GRN)', value: weights.billed },
    { label: 'DIFFERENCE', value: weights.difference },
    { label: 'SOURCE LOCATION', value: report.source },
    { label: 'VEHICLE NO.', value: view.wbi?.vehicle_no || EM_DASH },
  ];
  const one = (name: string, sheet: string, section: ReturnType<typeof sheetSection>) => () => ({
    name: `Challan-${number}-${name}`,
    sheets: [{ name: sheet, section }],
  });

  return {
    'GRN summary': one(
      'GRN-Summary',
      'Report',
      sheetSection<InwardBill>({
        title: `GRN Summary — Inward ${number}`,
        info: [
          company,
          { label: 'Commodity', value: view.commodity },
          { label: 'Grade', value: view.grade },
          { label: 'GRN', value: grnLabel },
        ],
        columns: [
          text('Sr No', (_, index) => index + 1, 6),
          text('Firm Name', (bill) => billCompany(bill, lookups), 22),
          billNo,
          billDate('Bill Date'),
          partyName,
          eway,
          ...goods,
          ...cost,
          ...settled,
        ],
        rows: bills,
        totals: true,
      })
    ),
    'Firm and challan-wise': one(
      'Firm-Challan',
      'Report',
      sheetSection<InwardBill>({
        title: `Firm/Challan-wise — ${view.company}`,
        info: [company, { label: 'Grade', value: view.grade }, { label: 'Inward Challan No', value: number }],
        columns: [
          text('GRN No', () => grnLabel, 12),
          item,
          grade,
          goods[0],
          text('Bag Type', () => view.bagType),
          goods[1],
          goods[2],
          ...cost,
          ...settled,
        ],
        rows: bills,
        totals: true,
      })
    ),
    'Export report': one(
      'Export-Report',
      'Report',
      sheetSection<InwardBill>({
        title: `Export Report — ${view.company}`,
        info: [company, { label: 'Grade', value: view.grade }, { label: 'Challan No', value: number }],
        columns: [
          text('RF', () => grnLabel),
          text('F', () => report.place),
          billDate('DATE'),
          item,
          grade,
          billNo,
          partyName,
          eway,
          ...goods,
          ...cost,
          figure('CGST', (bill) => bill.cgst, totals.cgst),
          figure('SGST', (bill) => bill.sgst, totals.sgst),
          figure('IGST', (bill) => bill.igst, totals.igst),
          settled[2],
          settled[1],
          figure('Payable Amt', payableOf, payableOf(totals)),
        ],
        rows: bills,
        totals: true,
        belowBlocks: [
          {
            title: 'Cost Summary',
            headers: ['Before Expenses', 'Total Cost (With Exp)', 'After GST Cost'],
            rows: costSummary(report),
          },
          { title: 'Weight Reconciliation', rows: reconciliation },
        ],
      })
    ),
    'GRN summary (final)': one(
      'GRN-Summary-Final',
      'Report',
      sheetSection<ChallanReport['totals']>({
        title: `GRN Summary — ${number}`,
        columns: [
          { label: 'Inward Id No', value: () => number },
          { label: 'Item', value: () => view.commodity },
          { label: 'Grade', value: () => view.grade },
          { label: 'Bag', value: (sum) => sum.total_bags, number: true },
          { label: 'Bill Wt', value: (sum) => sum.bill_weight, number: true },
          { label: 'Avg Wt', value: (sum) => ratio(sum.bill_weight, sum.total_bags), number: true },
          { label: 'Amt (Before Exp)', value: (sum) => sum.amount, number: true },
          { label: 'Avg Rate (Before Exp)', value: (sum) => ratio(sum.amount, sum.bill_weight), number: true },
          { label: 'Total Cost (Pre-GST)', value: (sum) => sum.amount_before_gst, number: true },
          { label: 'Avg Rate (Pre-GST)', value: (sum) => ratio(sum.amount_before_gst, sum.bill_weight), number: true },
          { label: 'After GST Amt', value: (sum) => sum.amount_after_gst, number: true },
          { label: 'Avg Rate (After GST)', value: (sum) => ratio(sum.amount_after_gst, sum.bill_weight), number: true },
        ],
        rows: [totals],
        belowBlocks: [
          { title: 'Weight Reconciliation', rows: [{ label: 'GRN No', value: grnLabel }, ...reconciliation] },
        ],
      })
    ),
  };
}

/** Goods alone, with expenses, and with GST: bags, weight, amount and rate of each. */
export const costSummary = ({ totals }: ChallanReport) => {
  const amounts = [totals.amount, totals.amount_before_gst, totals.amount_after_gst];
  return [
    { label: 'Total Bags', values: amounts.map(() => totals.total_bags) },
    { label: 'Total Weight', values: amounts.map(() => totals.bill_weight) },
    { label: 'Total Amount', values: amounts },
    { label: 'Avg Rate', values: amounts.map((amount) => ratio(amount, totals.bill_weight)) },
  ];
};
