import { useQueryClient } from '@tanstack/react-query';

import type { MasterLookups } from './lookups';
import type { BillEntry, GenerateGrnEntry, InwardWeighBridgeEntry } from '@/api/operations-api';
import request from '@/api/request';
import { details, facts, markup, signatures, table, type PrintDocument } from '@/features/print/html';
import { usePermissions } from '@/hooks/use-permissions';
import { refId } from '@/lib/format';
import { fmtISTDate } from '@/lib/ist-date';
import { wbiOfGrn } from '@/lib/grn-wbi';

const TWO = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const WHOLE = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const show = (format: Intl.NumberFormat) => (value: number | null | undefined) =>
  value === null || value === undefined || Number.isNaN(value) ? '—' : format.format(value);
const n2 = show(TWO);
const n0 = show(WHOLE);

/** Expenses on a bill, on top of the goods value and before GST. */
const expensesOf = (bill: BillEntry) => (Number(bill.amount_before_gst) || 0) - (Number(bill.amount) || 0);
const gstOf = (bill: BillEntry) => (Number(bill.cgst) || 0) + (Number(bill.sgst) || 0) + (Number(bill.igst) || 0);

/**
 * A GRN laid out for paper: the receipt, its weigh bridge details, what was
 * unloaded where, every bill on it with amounts, and the weight check.
 */
export function grnDocument({
  grn,
  wbi,
  bills,
  lookups,
}: {
  grn: GenerateGrnEntry;
  wbi?: InwardWeighBridgeEntry;
  /** Null when the role may not see bills. */
  bills: BillEntry[] | null;
  lookups: MasterLookups;
}): PrintDocument {
  const sorted = [...(bills ?? [])].sort((a, b) => (a.bill_number || 0) - (b.bill_number || 0));
  const sum = (of: (bill: BillEntry) => number | undefined) =>
    sorted.reduce((total, bill) => total + (Number(of(bill)) || 0), 0);
  const companyOf = (bill: BillEntry) =>
    bill.company ?? lookups.raw.companies.find((company) => company._id === refId(bill.company_id));

  const firms = [...new Set(sorted.map((bill) => companyOf(bill)?.company_name).filter(Boolean))];
  const firm = firms.length === 1 ? companyOf(sorted[0]) : undefined;

  const entries = grn.entries ?? [];
  const entryBags = entries.reduce((total, line) => total + (Number(line.bags_used) || 0), 0);
  const bagWeight = entries.reduce((total, line) => {
    const config = lookups.raw.bagTypeConfigs.find((item) => item._id === refId(line.bag_type_id));
    return total + (Number(line.bags_used) || 0) * (Number(config?.bag_weight) || 0);
  }, 0);

  // The weighed net less the bags themselves, against what the bills charge for.
  const unweighed = Boolean(wbi?.no_weighbridge);
  const gross = Number(wbi?.weight_fully_loaded) || 0;
  const tare = Number(wbi?.empty_weight) || 0;
  const kataNet = gross - tare - bagWeight;
  const billed = sum((bill) => bill.bill_weight);
  const weighed = (value: number) => (unweighed ? '—' : n2(value));
  const rupees = (value: number) => `₹${n2(value)}`;
  const transport = sum((bill) => bill.transport_amount);

  const body = markup`
    <header>
      <div>
        <h1>${firms.length > 0 ? firms.join(' · ') : '—'}</h1>
        ${firm?.office_address && markup`<div>${firm.office_address}</div>`}
        ${firm?.gst_no && markup`<div>GSTIN: ${firm.gst_no}</div>`}
      </div>
      <div class="right">
        <h1>GOODS RECEIPT NOTE</h1>
        <div>GRN No: <b>GRN-${grn.grn_id}</b></div>
        <div>Date: <b>${fmtISTDate(grn.date)}</b></div>
      </div>
    </header>
    <div class="columns">
      ${details([
        ['WBI No', grn.wbi_id],
        ['Vehicle', wbi?.vehicle_no],
        ['Driver', wbi?.driver_name],
      ])}
      ${details([
        ['From', lookups.sourceLocationName(wbi?.source_location_id)],
        ['Weigh bridge', unweighed ? 'No weigh bridge' : lookups.weighBridgeName(wbi?.weigh_bridge_id)],
        ['Slip No', wbi?.slip_number],
      ])}
      ${details([
        ['Total bags', n0(grn.total_bags)],
        ['Bags unloaded', n0(entryBags)],
        ['Bills', bills ? n0(sorted.length) : '—'],
      ])}
    </div>
    <h2>Goods received</h2>
    ${table(
      [
        { label: '#' },
        { label: 'Commodity' },
        { label: 'Grade' },
        { label: 'Bag type' },
        { label: 'Bags', number: true },
        { label: 'Location' },
        { label: 'Sample' },
        { label: 'Remarks' },
      ],
      entries.map((line, index) => [
        index + 1,
        lookups.commodityName(refId(line.commodity_id)),
        lookups.gradeName(refId(line.grade_id)),
        lookups.bagConfigName(refId(line.bag_type_id)),
        n0(line.bags_used),
        `${lookups.locationName(refId(line.location_id))} / ${lookups.subLocationName(refId(line.location_id), line.sub_location_id)}`,
        line.sample_collected
          ? 'Collected'
          : `Not collected${line.sample_not_collected_reason ? ` (${line.sample_not_collected_reason})` : ''}`,
        line.remarks,
      ]),
      ['', 'Total', '', '', n0(entryBags), '', '', '']
    )}
    <h2>Bills</h2>
    ${
      sorted.length === 0
        ? markup`<p class="muted">${bills ? 'No bills entered on this GRN yet.' : 'Bills are not shown for this user.'}</p>`
        : table(
            [
              { label: 'Sr' },
              { label: 'Firm' },
              { label: 'Bill No' },
              { label: 'Bill date' },
              { label: 'Party' },
              { label: 'Agent' },
              { label: 'E-way' },
              { label: 'Bags', number: true },
              { label: 'Weight (kg)', number: true },
              { label: 'Rate', number: true },
              { label: 'Amount', number: true },
              { label: 'Expenses', number: true },
              { label: 'Before GST', number: true },
              { label: 'GST', number: true },
              { label: 'After GST', number: true },
              { label: 'Discount', number: true },
              { label: 'Net', number: true },
            ],
            sorted.map((bill, index) => [
              index + 1,
              companyOf(bill)?.company_name ?? '—',
              bill.bill_no || '—',
              fmtISTDate(bill.bill_date),
              lookups.vendorName(refId(bill.party_id)),
              lookups.agentName(refId(bill.agent_id)),
              bill.eway_no || '—',
              n0(bill.total_bags),
              n2(bill.bill_weight),
              n2(bill.rate),
              n2(bill.amount),
              n2(expensesOf(bill)),
              n2(bill.amount_before_gst),
              n2(gstOf(bill)),
              n2(bill.amount_after_gst),
              n2(bill.discount),
              n2(bill.net_amount),
            ]),
            [
              '',
              'Total',
              '',
              '',
              '',
              '',
              '',
              n0(sum((bill) => bill.total_bags)),
              n2(billed),
              billed > 0 ? n2(sum((bill) => bill.amount) / billed) : '—',
              n2(sum((bill) => bill.amount)),
              n2(sum(expensesOf)),
              n2(sum((bill) => bill.amount_before_gst)),
              n2(sum(gstOf)),
              n2(sum((bill) => bill.amount_after_gst)),
              n2(sum((bill) => bill.discount)),
              n2(sum((bill) => bill.net_amount)),
            ]
          )
    }
    <div class="columns">
      <div>
        <h2>Weight check (kg)</h2>
        ${facts([
          ['Gross (loaded)', weighed(gross)],
          ['Tare (empty)', weighed(tare)],
          ['Less bardana (bag weight)', weighed(bagWeight)],
          ['Kata net', weighed(kataNet)],
          ['Billed weight', bills ? n2(billed) : '—'],
          ['Difference', bills ? weighed(kataNet - billed) : '—'],
        ])}
      </div>
      <div>
        ${
          bills &&
          markup`<h2>Amount summary</h2>${facts([
            ['Goods amount', rupees(sum((bill) => bill.amount))],
            ['Expenses', rupees(sum(expensesOf))],
            ['Total before GST', rupees(sum((bill) => bill.amount_before_gst))],
            ['GST', rupees(sum(gstOf))],
            ['Discount', rupees(sum((bill) => bill.discount))],
            ['Net payable', rupees(sum((bill) => bill.net_amount))],
            ...(transport > 0 ? [['Transport (on bills)', rupees(transport)] as [string, string]] : []),
          ])}`
        }
      </div>
    </div>
    ${signatures(['Prepared by', 'Checked by', 'Authorised signatory'])}`;

  return { title: `GRN-${grn.grn_id}`, landscape: true, body };
}

/** Makes the document of any GRN, fetching its bills for it. */
export function useGrnDocument(lookups: MasterLookups, wbis: InwardWeighBridgeEntry[] | undefined) {
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  return async (grn: GenerateGrnEntry) => {
    const bills = can('billing:read')
      ? await queryClient.fetchQuery({
          queryKey: ['bill-entries', 'grn', grn._id],
          queryFn: () => request.get<BillEntry[]>(`/api/bill-entries?grn_id=${grn._id}`).then((res) => res.data),
        })
      : null;
    return grnDocument({ grn, wbi: wbiOfGrn(wbis, grn), bills, lookups });
  };
}
