import type { StockGroup } from './grouping';
import {
  availableValue,
  computeTotals,
  fmtCurrency,
  fmtInt,
  fmtWeight,
  getEntryAgeDays,
  getStockBreakdown,
  ownerLabel,
  resolveBagLabel,
  resolveLocation,
  resolveName,
  stockSourceLabel,
  type LookupMaps,
} from './helpers';
import {
  FY_MOVEMENTS,
  type BuyerEntry,
  type BuyerSummary,
  type FinancialYearReport,
  type FyMovement,
  type PendingGrnStage,
  type PendingInward,
  type Qty,
  type SupplierEntry,
  type SupplierSummary,
} from '@/api/inventory-reports-api';
import type { StockLedgerEntry } from '@/api/operations-api';
import { sheetSection, type SheetColumn } from '@/features/export/section';
import type { ExcelExport } from '@/features/export/use-export';
import { markup, table, type PrintDocument } from '@/features/print/html';
import { formatDateTime } from '@/lib/format';
import { fmtISTDate, todayIST } from '@/lib/ist-date';
import type { WeightUnit } from '@/store/inventory-prefs-store';

const round = (value: number) => Number((value || 0).toFixed(2));

/** The full row of a stock entry. Weights are always in kg, whatever the screen shows. */
const stockColumns = (entries: StockLedgerEntry[], maps: LookupMaps): SheetColumn<StockLedgerEntry>[] => {
  const total = computeTotals(entries);
  return [
    { label: 'Entry No', value: (e) => e.entry_no, total: 'TOTAL (net of transfers)', width: 12 },
    { label: 'Old Lot No', value: (e) => e.lot_ref || '', width: 12 },
    { label: 'Source', value: stockSourceLabel, width: 16 },
    { label: 'Commodity', value: (e) => resolveName(e.commodity_id, maps.commodity, 'commodity_name') },
    { label: 'Grade', value: (e) => resolveName(e.grade_id, maps.grade, 'grade_name') },
    { label: 'Company', value: (e) => ownerLabel(e, maps), width: 18 },
    { label: 'Bag Type', value: (e) => resolveBagLabel(e.bag_type_id, maps), width: 18 },
    { label: 'Location', value: (e) => resolveLocation(e.location_id, e.sub_location_id, maps), width: 20 },
    { label: 'Age (days)', value: (e) => getEntryAgeDays(e) ?? '', number: true, total: '', width: 10 },
    { label: 'Orig Bags', value: (e) => e.original_bags, number: true, total: total.total_bags, width: 10 },
    { label: 'Orig Wt (kg)', value: (e) => round(e.original_weight), number: true, total: round(total.total_weight) },
    {
      label: 'Avail Bags',
      value: (e) => getStockBreakdown(e).available_bags,
      number: true,
      total: total.available_bags,
      width: 10,
    },
    {
      label: 'Avail Wt (kg)',
      value: (e) => round(getStockBreakdown(e).available_weight),
      number: true,
      total: round(total.available_weight),
    },
    {
      label: 'Allocated Bags',
      value: (e) => getStockBreakdown(e).prelot_bags + getStockBreakdown(e).preoutward_bags,
      number: true,
      total: total.prelot_bags + total.preoutward_bags,
    },
    {
      label: 'Consumed Bags',
      value: (e) => getStockBreakdown(e).consumed_bags,
      number: true,
      total: total.consumed_bags,
    },
    {
      label: 'Dispatched Bags',
      value: (e) => getStockBreakdown(e).dispatched_bags,
      number: true,
      total: total.dispatched_bags,
    },
    {
      label: 'Transferred Bags',
      value: (e) => getStockBreakdown(e).transferred_bags,
      number: true,
      total: total.transferred_bags,
    },
    { label: 'Rate/kg', value: (e) => round(e.rate_per_kg), number: true, total: '', width: 10 },
    { label: 'Value', value: (e) => round(e.original_amount), number: true, total: round(total.total_value) },
    { label: 'Avail Value', value: (e) => round(availableValue(e)), number: true, total: round(total.available_value) },
    { label: 'Created', value: (e) => formatDateTime(e.createdAt), width: 18 },
    { label: 'Updated', value: (e) => formatDateTime(e.updatedAt), width: 18 },
  ];
};

const generated = () => [{ label: 'Generated', value: formatDateTime(new Date().toISOString()) }];

/** Headings and rows, for a CSV file. */
const grid = <Row>(columns: SheetColumn<Row>[], rows: Row[]) => [
  columns.map((column) => column.label),
  ...rows.map((row, index) => columns.map((column) => column.value(row, index) ?? '')),
];

export const stockExcel = (entries: StockLedgerEntry[], maps: LookupMaps): ExcelExport => ({
  name: 'stock-ledger',
  sheets: [
    {
      name: 'Stock ledger',
      section: sheetSection({
        title: `Stock Ledger — ${entries.length} entries`,
        info: generated(),
        columns: stockColumns(entries, maps),
        rows: entries,
        totals: true,
      }),
    },
  ],
});

export const stockCsv = (entries: StockLedgerEntry[], maps: LookupMaps) => grid(stockColumns(entries, maps), entries);

export const stockPrint = (entries: StockLedgerEntry[], maps: LookupMaps, unit: WeightUnit): PrintDocument => {
  const total = computeTotals(entries);
  return {
    title: `Stock ledger ${todayIST()}`,
    landscape: true,
    body: markup`<header>
        <h1>Stock ledger</h1>
        <div class="right">${entries.length} entries<br />${fmtISTDate(todayIST())}</div>
      </header>
      <h2>Entries</h2>
      ${table(
        [
          { label: 'Entry' },
          { label: 'Source' },
          { label: 'Goods' },
          { label: 'Company' },
          { label: 'Location' },
          { label: 'Bags', number: true },
          { label: 'Weight', number: true },
          { label: 'Avail bags', number: true },
          { label: 'Avail weight', number: true },
          { label: 'Rate/kg', number: true },
          { label: 'Avail value', number: true },
        ],
        entries.map((e) => {
          const parts = getStockBreakdown(e);
          return [
            `#${e.entry_no}`,
            stockSourceLabel(e),
            `${resolveName(e.commodity_id, maps.commodity, 'commodity_name')} · ${resolveName(e.grade_id, maps.grade, 'grade_name')}`,
            ownerLabel(e, maps),
            resolveLocation(e.location_id, e.sub_location_id, maps),
            fmtInt(e.original_bags),
            fmtWeight(e.original_weight, unit),
            fmtInt(parts.available_bags),
            fmtWeight(parts.available_weight, unit),
            fmtCurrency(e.rate_per_kg),
            fmtCurrency(availableValue(e)),
          ];
        }),
        [
          'Total, net of transfers',
          '',
          '',
          '',
          '',
          fmtInt(total.total_bags),
          fmtWeight(total.total_weight, unit),
          fmtInt(total.available_bags),
          fmtWeight(total.available_weight, unit),
          '',
          fmtCurrency(total.available_value),
        ]
      )}`,
  };
};

const groupColumns = (groups: StockGroup[]): SheetColumn<StockGroup>[] => {
  const sum = (key: keyof StockGroup) => round(groups.reduce((all, group) => all + Number(group[key]), 0));
  const figure = (label: string, key: Exclude<keyof StockGroup, 'key' | 'label'>): SheetColumn<StockGroup> => ({
    label,
    value: (group) => round(group[key]),
    number: true,
    total: sum(key),
  });
  const rate = (weight: number, value: number) => round(weight > 0 ? value / weight : 0);
  return [
    { label: 'Name', value: (group) => group.label, width: 24 },
    figure('Entries', 'entries'),
    figure('Total Bags', 'totalBags'),
    figure('Total Wt (kg)', 'totalWeight'),
    figure('Total Value', 'totalValue'),
    figure('Avail Bags', 'availableBags'),
    figure('Avail Wt (kg)', 'availableWeight'),
    figure('Avail Value', 'availableValue'),
    {
      label: 'Avg Rate/kg',
      value: (group) => rate(group.totalWeight, group.totalValue),
      number: true,
      total: rate(sum('totalWeight'), sum('totalValue')),
    },
    figure('Allocated', 'allocatedBags'),
    figure('Consumed', 'consumedBags'),
    figure('Dispatched', 'dispatchedBags'),
  ];
};

export const groupsExcel = (groups: StockGroup[], by: string): ExcelExport => ({
  name: `stock-by-${by}`,
  sheets: [
    {
      name: `By ${by}`,
      section: sheetSection({
        title: `Stock by ${by}`,
        info: generated(),
        columns: groupColumns(groups),
        rows: groups,
        totals: true,
      }),
    },
  ],
});

export const groupsCsv = (groups: StockGroup[]) => grid(groupColumns(groups), groups);

export const STAGE_LABEL: Record<PendingGrnStage, string> = {
  NEEDS_BILLS: 'Bills not entered',
  NEEDS_ASSIGNMENT: 'Bills not assigned',
  READY_FOR_INWARD: 'Ready for inward',
};

export function pendingExcel(data: PendingInward): ExcelExport {
  const lines = data.grn_without_inward.flatMap((grn) => grn.lines.map((line, index) => ({ grn, line, index })));
  type Line = (typeof lines)[number];
  /** What belongs to the whole GRN goes on its first line only. */
  const once = (value: (grn: Line['grn']) => string | number) => (row: Line) => (row.index === 0 ? value(row.grn) : '');
  return {
    name: `pending-inward-${todayIST()}`,
    sheets: [
      {
        name: 'GRN without inward',
        section: sheetSection({
          title: 'GRNs without inward entry (not in stock)',
          columns: [
            { label: 'GRN', value: (row) => row.grn.grn_id, width: 10 },
            { label: 'Date', value: (row) => fmtISTDate(row.grn.date), width: 12 },
            { label: 'WBI', value: (row) => row.grn.wbi_id, width: 10 },
            { label: 'Vehicle', value: (row) => row.grn.vehicle_no, width: 14 },
            { label: 'Status', value: (row) => STAGE_LABEL[row.grn.stage], width: 18 },
            { label: 'Commodity', value: (row) => row.line.commodity },
            { label: 'Grade', value: (row) => row.line.grade },
            { label: 'Bags', value: (row) => row.line.bags, number: true, width: 8 },
            {
              label: 'Location',
              value: (row) => [row.line.location, row.line.sub_location_id].filter(Boolean).join(' / '),
              width: 18,
            },
            { label: 'Bills', value: once((grn) => grn.bills.count), number: true, width: 8 },
            { label: 'Billed bags', value: once((grn) => grn.bills.bags), number: true, width: 10 },
            { label: 'Bill net amount', value: once((grn) => grn.bills.net_amount), number: true },
            { label: 'Suppliers', value: once((grn) => grn.suppliers.join(', ')), width: 28 },
          ],
          rows: lines,
        }),
      },
      {
        name: 'WBI without GRN',
        section: sheetSection({
          title: 'Weigh bridge entries without GRN (not in stock)',
          columns: [
            { label: 'WBI', value: (wbi) => wbi.wbi_id, width: 10 },
            { label: 'Date', value: (wbi) => fmtISTDate(wbi.date), width: 12 },
            { label: 'Vehicle', value: (wbi) => wbi.vehicle_no, width: 14 },
            { label: 'Driver', value: (wbi) => wbi.driver_name },
            { label: 'Source', value: (wbi) => wbi.source_location },
            { label: 'Commodities', value: (wbi) => wbi.commodities.join(', '), width: 22 },
            { label: 'Bags', value: (wbi) => wbi.total_bags, number: true, width: 8 },
            { label: 'Net weight (kg)', value: (wbi) => wbi.net_weight, number: true },
            { label: 'Empty weight', value: (wbi) => (wbi.weighed_empty ? 'Recorded' : 'Awaiting'), width: 12 },
          ],
          rows: data.wbi_without_grn,
        }),
      },
    ],
  };
}

/** Bags, kg and ₹ of one figure, as three columns. */
const qtyColumns = <Row>(label: string, of: (row: Row) => Qty, total?: Qty): SheetColumn<Row>[] => [
  { label: `${label} bags`, value: (row) => of(row).bags, number: true, total: total?.bags, width: 12 },
  { label: `${label} kg`, value: (row) => of(row).weight, number: true, total: total?.weight, width: 13 },
  { label: `${label} ₹`, value: (row) => of(row).amount, number: true, total: total?.amount, width: 14 },
];

export function vendorExcel(
  report: {
    suppliers: SupplierSummary[];
    supplierEntries: SupplierEntry[];
    buyers: BuyerSummary[];
    buyerEntries: BuyerEntry[];
  },
  maps: LookupMaps,
  period: string
): ExcelExport {
  const info = [{ label: 'Period', value: period }];
  const goods = <Row extends { commodity_id: string; grade_id: string; company_id: string }>(): SheetColumn<Row>[] => [
    { label: 'Commodity', value: (row) => resolveName(row.commodity_id, maps.commodity) },
    { label: 'Grade', value: (row) => resolveName(row.grade_id, maps.grade) },
    { label: 'Company', value: (row) => resolveName(row.company_id, maps.company), width: 18 },
  ];
  return {
    name: `vendor-report-${period.replace(/[^\w-]+/g, '_')}`,
    sheets: [
      {
        name: 'Suppliers',
        section: sheetSection({
          title: 'Suppliers — received and where it went',
          info,
          columns: [
            { label: 'Supplier', value: (s) => s.vendor_name, width: 24 },
            { label: 'Bills', value: (s) => s.bills.count, number: true },
            { label: 'Bills pending inward', value: (s) => s.bills.pending_count, number: true },
            { label: 'Bill weight (kg)', value: (s) => s.bills.weight, number: true },
            { label: 'Amount', value: (s) => s.bills.amount, number: true },
            { label: 'Before GST', value: (s) => s.bills.amount_before_gst, number: true },
            { label: 'GST', value: (s) => s.bills.gst, number: true },
            { label: 'Net amount', value: (s) => s.bills.net_amount, number: true },
            ...qtyColumns<SupplierSummary>('Received', (s) => s.received),
            ...qtyColumns<SupplierSummary>('Into lots', (s) => s.consumed),
            ...qtyColumns<SupplierSummary>('Dispatched', (s) => s.dispatched),
            ...qtyColumns<SupplierSummary>('Transferred', (s) => s.transferred),
            ...qtyColumns<SupplierSummary>('In stock', (s) => s.in_stock),
            ...qtyColumns<SupplierSummary>('Reserved', (s) => s.reserved),
          ],
          rows: report.suppliers,
        }),
      },
      {
        name: 'Supplier entries',
        section: sheetSection({
          title: 'Supplier entries — every inward stock row',
          info,
          columns: [
            { label: 'Supplier', value: (e) => e.vendor_name, width: 22 },
            { label: 'GRN', value: (e) => e.grn_id, width: 8 },
            { label: 'GRN date', value: (e) => fmtISTDate(e.grn_date), width: 12 },
            { label: 'Vehicle', value: (e) => e.vehicle_no, width: 14 },
            { label: 'Bill no(s)', value: (e) => e.bill_nos.join(', '), width: 14 },
            { label: 'Entry no', value: (e) => e.entry_no, width: 12 },
            ...goods<SupplierEntry>(),
            { label: 'Location', value: (e) => resolveLocation(e.location_id, e.sub_location_id, maps), width: 20 },
            { label: 'Share', value: (e) => e.share, number: true },
            { label: 'Bags', value: (e) => e.received_bags, number: true },
            { label: 'Weight (kg)', value: (e) => e.received_weight, number: true },
            { label: 'Amount', value: (e) => e.amount, number: true },
            { label: 'Rate/kg', value: (e) => e.rate_per_kg, number: true },
            { label: 'Into lots', value: (e) => e.consumed_bags, number: true },
            { label: 'Dispatched', value: (e) => e.dispatched_bags, number: true },
            { label: 'Transferred', value: (e) => e.transferred_bags, number: true },
            { label: 'In stock bags', value: (e) => e.in_stock_bags, number: true },
            { label: 'In stock kg', value: (e) => e.in_stock_weight, number: true },
            { label: 'In stock ₹', value: (e) => e.in_stock_amount, number: true },
          ],
          rows: report.supplierEntries,
        }),
      },
      {
        name: 'Buyers',
        section: sheetSection({
          title: 'Buyers — what went out to them',
          info,
          columns: [
            { label: 'Buyer', value: (b) => b.vendor_name, width: 24 },
            { label: 'Outwards', value: (b) => b.outwards, number: true },
            { label: 'Bags', value: (b) => b.dispatched.bags, number: true },
            { label: 'Weight (kg)', value: (b) => b.dispatched.weight, number: true },
            { label: 'Stock cost', value: (b) => b.dispatched.amount, number: true },
            { label: 'Sale bills', value: (b) => b.bills.count, number: true },
            { label: 'Bill weight (kg)', value: (b) => b.bills.weight, number: true },
            { label: 'Bill amount', value: (b) => b.bills.amount, number: true },
            { label: 'Bill net amount', value: (b) => b.bills.net_amount, number: true },
          ],
          rows: report.buyers,
        }),
      },
      {
        name: 'Buyer entries',
        section: sheetSection({
          title: 'Buyer entries — every dispatch',
          info,
          columns: [
            { label: 'Buyer', value: (e) => e.vendor_name, width: 24 },
            { label: 'Outward', value: (e) => e.outward_no, width: 10 },
            { label: 'Date', value: (e) => fmtISTDate(e.date), width: 12 },
            { label: 'Entry no', value: (e) => e.entry_no, width: 12 },
            ...goods<BuyerEntry>(),
            { label: 'Bags', value: (e) => e.bags, number: true },
            { label: 'Weight (kg)', value: (e) => e.weight, number: true },
            { label: 'Stock cost', value: (e) => e.cost_amount, number: true },
          ],
          rows: report.buyerEntries,
        }),
      },
    ],
  };
}

export const MOVEMENT_LABEL: Record<FyMovement, string> = {
  inward: 'Inward',
  opening_entry: 'Opening entries',
  lot_output: 'Lot output',
  transfer_in: 'Transfer in',
  consumed: 'Into lots',
  dispatched: 'Dispatched',
  transfer_out: 'Transfer out',
};

export const yearExcel = (report: FinancialYearReport, scope: string): ExcelExport => ({
  name: `stock-${report.label.replace(/\s+/g, '-')}`,
  sheets: [
    {
      name: report.label,
      section: sheetSection({
        title: `Stock ${report.label} (${report.from} to ${report.to})`,
        info: [
          { label: 'Scope', value: scope },
          { label: 'Value', value: "At each stock row's cost rate, before GST" },
        ],
        columns: [
          { label: 'Commodity', value: (line) => line.commodity_name, total: 'Total' },
          { label: 'Grade', value: (line) => line.grade_name },
          ...qtyColumns<FinancialYearReport['lines'][number]>('Opening', (line) => line.opening, report.totals.opening),
          ...FY_MOVEMENTS.flatMap((key) =>
            qtyColumns<FinancialYearReport['lines'][number]>(
              MOVEMENT_LABEL[key],
              (line) => line[key],
              report.totals[key]
            )
          ),
          ...qtyColumns<FinancialYearReport['lines'][number]>('Closing', (line) => line.closing, report.totals.closing),
        ],
        rows: report.lines,
        totals: true,
      }),
    },
  ],
});
