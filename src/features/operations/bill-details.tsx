import { View } from 'react-native';

import { billCompany, type InwardBill } from './inward-view';
import type { MasterLookups } from './lookups';
import type { BillEntry } from '@/api/operations-api';
import { SectionHeader } from '@/components/ui/card';
import { DetailRow } from '@/components/ui/misc';
import { EM_DASH, formatCurrency, formatDate, formatNumber, humanize } from '@/lib/format';
import { gstRateOf } from '@/lib/gst';
import { useTheme } from '@/theme';

export const BILL_EXPENSES = [
  ['other_exp1', 'Other expense 1'],
  ['other_exp2', 'Other expense 2'],
  ['other_exp3', 'Other expense 3'],
  ['adhat_exp', 'Adhat'],
  ['dalali', 'Dalali'],
  ['kkc', 'KKC'],
  ['mandi_tax', 'Mandi tax'],
  ['labour_exp', 'Labour'],
  ['transport_amount', 'Transport'],
] as const satisfies [keyof BillEntry, string][];

const kg = (value: number) => `${formatNumber(value)} kg`;
const perUnit = (amount: number, of: number) => (amount && of ? amount / of : 0);

/** Everything on a purchase bill, for reading. Expenses that were not charged are left out. */
export function BillDetails({ bill, lookups }: { bill: InwardBill; lookups: MasterLookups }) {
  const theme = useTheme();
  const expenses = BILL_EXPENSES.filter(([key]) => bill[key]);
  const avgWeight = perUnit(bill.bill_weight, bill.total_bags);
  const { adjustment_amount, adjustment_bags, adjustment_weight } = bill;

  return (
    <View style={{ gap: theme.spacing.xl }}>
      <View>
        <SectionHeader title="Bill" />
        <DetailRow label="Bill date" value={formatDate(bill.bill_date)} />
        <DetailRow label="E-way no" value={bill.eway_no} />
        <DetailRow label="Company" value={billCompany(bill, lookups)} />
        <DetailRow label="Party" value={lookups.vendorName(bill.party_id)} />
        <DetailRow label="Agent" value={lookups.agentName(bill.agent_id)} />
        <DetailRow label="Commodity" value={lookups.commodityName(bill.commodity_id)} />
        <DetailRow label="Grade" value={lookups.gradeName(bill.grade_id)} />
        <DetailRow label="Baradana" value={humanize(bill.baradana_type_id || '') || EM_DASH} />
        <DetailRow label="Freight" value={humanize(bill.freight_type_id || '') || EM_DASH} />
        <DetailRow label="Remarks" value={bill.remarks} />
      </View>
      <View>
        <SectionHeader title="Quantity and price" />
        <DetailRow label="Bags" value={formatNumber(bill.total_bags)} />
        <DetailRow label="Bill weight" value={kg(bill.bill_weight)} />
        <DetailRow label="Average weight" value={avgWeight ? `${kg(avgWeight)} per bag` : EM_DASH} />
        <DetailRow label="Rate" value={`${formatCurrency(bill.rate)}/kg`} />
        <DetailRow label="Amount" value={formatCurrency(bill.amount)} />
      </View>
      <View>
        <SectionHeader title="Expenses" caption={expenses.length ? undefined : 'None charged'} />
        {expenses.map(([key, label]) => (
          <DetailRow key={key} label={label} value={formatCurrency(bill[key])} />
        ))}
      </View>
      <View>
        <SectionHeader title="Tax and total" />
        <DetailRow label="Before GST" value={formatCurrency(bill.amount_before_gst)} />
        {!!adjustment_amount && <DetailRow label="Adjustment, amount" value={formatCurrency(adjustment_amount)} />}
        {!!adjustment_bags && <DetailRow label="Adjustment, bags" value={formatNumber(adjustment_bags)} />}
        {!!adjustment_weight && <DetailRow label="Adjustment, weight" value={kg(adjustment_weight)} />}
        <DetailRow label="GST rate" value={`${formatNumber(gstRateOf(bill))}%`} />
        {bill.igst ? (
          <DetailRow label="IGST" value={formatCurrency(bill.igst)} />
        ) : (
          <>
            <DetailRow label="CGST" value={formatCurrency(bill.cgst)} />
            <DetailRow label="SGST" value={formatCurrency(bill.sgst)} />
          </>
        )}
        <DetailRow label="After GST" value={formatCurrency(bill.amount_after_gst)} />
        <DetailRow label="Discount" value={formatCurrency(bill.discount)} />
        <DetailRow label="Net amount" value={formatCurrency(bill.net_amount)} emphasis />
      </View>
    </View>
  );
}
