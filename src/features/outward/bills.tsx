import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { firmOf, partyOf } from './challan-report';
import { billSums, leftToBill, OUTWARD_EXPENSES } from './outward-bill';
import {
  useDeleteOutwardBillEntry,
  useOutwardBillEntries,
  type OutwardBillEntry,
  type OutwardEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ActionSheet } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { SummaryStrip } from '@/components/summary-strip';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { Callout, DetailRow } from '@/components/ui/misc';
import { ConfirmSheet, Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { useModulePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { gstRateOf } from '@/lib/gst';
import { useTheme } from '@/theme';

const kg = (value: number) => `${formatNumber(value)} kg`;

/** The sales bills of an outward, which may have several. */
export function OutwardBills({ outward }: { outward: OutwardEntry }) {
  const theme = useTheme();
  const router = useRouter();
  const { canCreate, canUpdate, canDelete } = useModulePermissions('outward-bill');
  const query = useOutwardBillEntries(outward._id);
  const remove = useDeleteOutwardBillEntry();
  const [reading, setReading] = useState<OutwardBillEntry | null>(null);
  const [menuFor, setMenuFor] = useState<OutwardBillEntry | null>(null);
  const [deleting, setDeleting] = useState<OutwardBillEntry | null>(null);

  const bills = query.data ?? [];
  const sums = billSums(bills);
  const left = leftToBill(outward, bills);
  const openForm = (id?: string) =>
    router.push(`/operations/outward/bill?outwardId=${outward._id}${id ? `&id=${id}` : ''}`);

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting._id);
      toast.success(`Bill ${deleting.bill_no} deleted`);
      setDeleting(null);
    } catch (error) {
      toastApiError(error, 'Could not delete the bill');
    }
  };

  return (
    <View style={{ gap: theme.spacing.md }}>
      <SectionHeader
        title={`Bills (${bills.length})`}
        caption={query.data && `${formatNumber(left.bags)} of ${formatNumber(outward.total_bags)} bags not billed`}
        action={
          canCreate && query.data ? (
            <Button label="Add bill" icon="add" size="sm" variant="outline" onPress={() => openForm()} />
          ) : undefined
        }
      />
      {query.isError && (
        <Callout tone="danger" title="Could not load the bills" description={getErrorMessage(query.error)} />
      )}
      {bills.length === 0 && !query.isError && (
        <Card>
          <Text tone="muted">{query.isLoading ? 'Loading bills…' : 'No bills for this outward yet.'}</Text>
        </Card>
      )}
      {bills.length > 0 && (
        <SummaryStrip
          title="Billed"
          bags={sums.bags}
          weight={sums.weight}
          amount={sums.amount}
          more={[{ label: 'Net amount', value: formatCurrency(sums.net) }]}
        />
      )}
      {bills.map((bill) => (
        <RecordCard
          key={bill._id}
          title={`Bill ${bill.bill_no}`}
          subtitle={[partyOf(bill), formatDate(bill.bill_date)].join(' · ')}
          fields={[
            { label: 'Firm', value: firmOf(bill) },
            { label: 'E-way no', value: bill.eway_no },
            { label: 'Billed', value: `${formatNumber(bill.total_bags)} bags, ${kg(bill.bill_weight)}` },
            { label: 'Rate', value: `${formatCurrency(bill.rate)}/kg` },
            { label: 'Amount', value: formatCurrency(bill.amount) },
            { label: 'Net amount', value: formatCurrency(bill.net_amount), emphasis: true },
          ]}
          onPress={() => setReading(bill)}
          onMenu={() => setMenuFor(bill)}
        />
      ))}

      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor ? `Bill ${menuFor.bill_no}` : undefined}
        actions={[
          { label: 'View full bill', icon: 'eye-outline', onPress: () => setReading(menuFor) },
          {
            label: 'Edit',
            icon: 'create-outline',
            disabled: !canUpdate || menuFor?.is_mutable === false,
            disabledReason: canUpdate ? 'Locked — this bill can no longer be edited' : 'Your role cannot change this',
            onPress: () => menuFor && openForm(menuFor._id),
          },
          {
            label: 'Delete',
            icon: 'trash-outline',
            tone: 'danger',
            disabled: !canDelete || menuFor?.is_deletable === false,
            disabledReason: canDelete ? 'Locked — this bill can no longer be deleted' : 'Your role cannot delete this',
            onPress: () => setDeleting(menuFor),
          },
        ]}
      />
      <Sheet
        open={reading !== null}
        onClose={() => setReading(null)}
        title={reading ? `Bill ${reading.bill_no}` : ''}
        subtitle={reading ? partyOf(reading) : undefined}
      >
        <SheetBody>{reading && <FullBill bill={reading} />}</SheetBody>
      </Sheet>
      <ConfirmSheet
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => void handleDelete()}
        loading={remove.isPending}
        title={deleting ? `Delete bill ${deleting.bill_no}?` : ''}
        description="Its bags can then be billed again. This cannot be undone."
      />
    </View>
  );
}

/** Everything on a sales bill, for reading. Expenses that were not charged are left out. */
export function FullBill({ bill }: { bill: OutwardBillEntry }) {
  const theme = useTheme();
  const expenses = OUTWARD_EXPENSES.filter(([key]) => bill[key]);
  return (
    <View style={{ gap: theme.spacing.xl }}>
      <View>
        <SectionHeader title="Bill" />
        <DetailRow label="Bill date" value={formatDate(bill.bill_date)} />
        <DetailRow label="E-way no" value={bill.eway_no} />
        <DetailRow label="Firm" value={firmOf(bill)} />
        <DetailRow label="Party" value={partyOf(bill)} />
        <DetailRow label="Freight type" value={bill.freight_type_id} />
        <DetailRow label="Remarks" value={bill.remarks} />
      </View>
      <View>
        <SectionHeader title="Quantity and price" />
        <DetailRow label="Bags" value={formatNumber(bill.total_bags)} />
        <DetailRow label="Bill weight" value={kg(bill.bill_weight)} />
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
        <DetailRow label="GST rate" value={`${formatNumber(gstRateOf(bill))}%`} />
        <TaxRows {...bill} />
        <DetailRow label="After GST" value={formatCurrency(bill.amount_after_gst)} />
        <DetailRow label="Discount" value={formatCurrency(bill.discount)} />
        <DetailRow label="Net amount" value={formatCurrency(bill.net_amount)} emphasis />
      </View>
    </View>
  );
}

/** IGST, or its two halves within the state. */
export function TaxRows({ cgst, sgst, igst }: Pick<OutwardBillEntry, 'cgst' | 'sgst' | 'igst'>) {
  if (igst) return <DetailRow label="IGST" value={formatCurrency(igst)} />;
  return (
    <>
      <DetailRow label="CGST" value={formatCurrency(cgst)} />
      <DetailRow label="SGST" value={formatCurrency(sgst)} />
    </>
  );
}
