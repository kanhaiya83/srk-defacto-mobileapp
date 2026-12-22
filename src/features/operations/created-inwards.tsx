import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { BillDetails } from './bill-details';
import { goodsFilters } from './goods-filters';
import { inwardView, type InwardBill, type InwardView } from './inward-view';
import type { MasterLookups } from './lookups';
import { useInwardEntries, useInwardWeighBridgeEntries } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Button } from '@/components/ui/button';
import { SectionHeader } from '@/components/ui/card';
import { DetailRow } from '@/components/ui/misc';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useListMemos } from '@/features/memos/scope-memos';
import { gradesOfGrn } from '@/features/memos/scopes';
import { MemoBadge } from '@/features/memos/stock-memos';
import { CREATED_ON_FIELD, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useFieldFilters } from '@/hooks/use-field-filters';
import { usePermissions } from '@/hooks/use-permissions';
import { EM_DASH, formatCurrency, formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

const kg = (value: number) => `${formatNumber(value)} kg`;

/** Inward entries in one shape for lists: used here and by the challan reports. */
export function useInwardViews(storageKey: string, lookups: MasterLookups) {
  const { can } = usePermissions();
  // Inward entries have no date of their own: they are filtered by when they were created.
  const dateFilter = useDateRangeFilter({ storageKey, fields: CREATED_ON_FIELD });
  const inwards = useInwardEntries(dateFilter.query);
  const { data: wbis } = useInwardWeighBridgeEntries(null, can('wbi:read'));
  const views = useMemo(
    () => (inwards.data ?? []).map((inward) => inwardView(inward, wbis, lookups)),
    [inwards.data, wbis, lookups]
  );
  const filters = useFieldFilters<InwardView>(
    goodsFilters(lookups, ({ companyId, item }) => [
      {
        company: companyId,
        commodity: item?.commodity_id,
        grade: item?.grade_id,
        location: item?.location_id,
        subLocation: item?.sub_location_id,
      },
    ])
  );

  return {
    views,
    listProps: {
      items: filters.apply(views),
      isLoading: inwards.isLoading,
      isError: inwards.isError,
      errorMessage: inwards.error ? getErrorMessage(inwards.error) : undefined,
      onRefresh: () => void inwards.refetch(),
      refreshing: inwards.isRefetching,
      keyExtractor: (view: InwardView) => view.inward._id,
      recencyKey: (view: InwardView) => view.inward.createdAt,
      dateFilter,
      fieldFilters: filters,
      noun: 'inwards',
      searchPlaceholder: 'Search inward, GRN, vehicle…',
      searchFields: (view: InwardView) => [
        view.inward.entry_no,
        view.company,
        view.commodity,
        view.grade,
        view.grn && `GRN ${view.grn.grn_id}`,
        view.wbi?.vehicle_no,
        ...view.bills.flatMap((bill) => [bill.bill_no, lookups.vendorName(bill.party_id)]),
      ],
      sorts: [
        { key: 'entry_no', label: 'Inward no', value: (view: InwardView) => view.inward.entry_no },
        { key: 'company', label: 'Company', value: (view: InwardView) => view.company },
        { key: 'commodity', label: 'Commodity', value: (view: InwardView) => view.commodity },
        { key: 'grade', label: 'Grade', value: (view: InwardView) => view.grade },
        { key: 'bags', label: 'Bags', kind: 'number' as const, value: (view: InwardView) => view.bags },
        { key: 'weight', label: 'Weight', kind: 'number' as const, value: (view: InwardView) => view.weight },
        { key: 'amount', label: 'Amount', kind: 'number' as const, value: (view: InwardView) => view.amount },
        { key: 'bills', label: 'Bills', kind: 'number' as const, value: (view: InwardView) => view.bills.length },
        {
          key: 'updated',
          label: 'Last updated',
          kind: 'date' as const,
          value: (view: InwardView) => view.inward.updatedAt,
        },
      ],
      summary: (visible: InwardView[]) => ({
        bags: visible.reduce((sum, view) => sum + view.bags, 0),
        weight: visible.reduce((sum, view) => sum + view.weight, 0),
        amount: visible.reduce((sum, view) => sum + view.amount, 0),
      }),
    },
  };
}

/** Inward entries already in stock, each with the bills it was made from. */
export function CreatedInwards({ lookups, header }: { lookups: MasterLookups; header: React.ReactNode }) {
  const theme = useTheme();
  const router = useRouter();
  const { can } = usePermissions();
  const { views, listProps } = useInwardViews('inward', lookups);
  const [open, setOpen] = useState<InwardView | null>(null);
  const { memosOf, memoSheet } = useListMemos(
    'GRN',
    views.flatMap(({ grn }) => (grn ? [grn._id] : []))
  );
  const openReport = (view: InwardView) => router.push(`/operations/challan-report/${view.inward._id}`);

  return (
    <>
      <ListBody<InwardView>
        header={header}
        {...listProps}
        emptyTitle="No inwards yet"
        emptyDescription="They appear here once created from a GRN's bills."
        renderItem={(view) => (
          <RecordCard
            title={`Inward ${view.inward.entry_no}`}
            subtitle={[`GRN ${view.grn?.grn_id ?? EM_DASH}`, view.wbi?.vehicle_no, formatDate(view.inward.createdAt)]
              .filter(Boolean)
              .join(' · ')}
            fields={[
              { label: 'Company', value: view.company },
              { label: 'Goods', value: `${view.commodity} · ${view.grade}` },
              { label: 'Bags', value: formatNumber(view.bags), emphasis: true },
              { label: 'Weight', value: kg(view.weight) },
              { label: 'Amount', value: formatCurrency(view.amount) },
              { label: 'Bills', value: view.bills.length },
            ]}
            memos={
              view.grn &&
              memosOf(view.grn._id, `GRN ${view.grn.grn_id}`, gradesOfGrn(view.grn.entries, lookups.gradeName))
            }
            onPress={() => setOpen(view)}
            footer={
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.md }}>
                {can('challan-report:read') && (
                  <Button
                    label="Challan report"
                    accessibilityLabel={`Challan report of inward ${view.inward.entry_no}`}
                    icon="document-text-outline"
                    variant="outline"
                    size="sm"
                    onPress={() => openReport(view)}
                  />
                )}
                <MemoBadge stockLedgerId={view.inward.stock_ledger_id} entryNo={view.inward.entry_no} />
              </View>
            }
          />
        )}
      />
      {open && <InwardSheet view={open} lookups={lookups} onClose={() => setOpen(null)} />}
      {memoSheet}
    </>
  );
}

function InwardSheet({ view, lookups, onClose }: { view: InwardView; lookups: MasterLookups; onClose: () => void }) {
  const [bill, setBill] = useState<InwardBill | null>(null);
  const { inward, grn, item, wbi, bills } = view;

  if (bill) {
    return (
      <Sheet
        open
        onClose={() => setBill(null)}
        title={`Bill ${bill.bill_no}`}
        subtitle={lookups.vendorName(bill.party_id)}
        footer={
          <Button
            label="Back to inward"
            icon="chevron-back"
            variant="outline"
            fullWidth
            onPress={() => setBill(null)}
          />
        }
      >
        <SheetBody>
          <BillDetails bill={bill._fullBill ?? bill} lookups={lookups} />
        </SheetBody>
      </Sheet>
    );
  }

  return (
    <Sheet open onClose={onClose} title={`Inward ${inward.entry_no}`} subtitle={view.company}>
      <SheetBody>
        <View>
          <DetailRow label="GRN" value={grn?.grn_id} />
          <DetailRow label="Vehicle" value={wbi?.vehicle_no} />
          <DetailRow label="Bags on the GRN" value={formatNumber(grn?.total_bags)} />
          <DetailRow label="Commodity" value={view.commodity} />
          <DetailRow label="Grade" value={view.grade} />
          <DetailRow label="Bag type" value={view.bagType} />
          <DetailRow label="Bags in this entry" value={formatNumber(item?.bags_used)} />
          <DetailRow
            label="Location"
            value={`${lookups.locationName(item?.location_id)} / ${lookups.subLocationName(item?.location_id, item?.sub_location_id)}`}
          />
          <DetailRow label="Created" value={formatDateTime(inward.createdAt)} />
          <DetailRow label="Updated" value={formatDateTime(inward.updatedAt)} />
        </View>
        <View>
          <SectionHeader title="Bills" caption="The part of each bill that came into this inward" />
          <BillRows bills={bills} lookups={lookups} onOpen={setBill} />
        </View>
      </SheetBody>
    </Sheet>
  );
}

/** Bills as tappable rows: whose, how much, and at what rate. */
export function BillRows({
  bills,
  lookups,
  onOpen,
}: {
  bills: InwardBill[];
  lookups: MasterLookups;
  onOpen: (bill: InwardBill) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.spacing.sm }}>
      {bills.map((bill) => {
        const average = bill.total_bags ? bill.bill_weight / bill.total_bags : 0;
        return (
          <Pressable
            key={bill._id}
            accessibilityRole="button"
            accessibilityHint="Opens the bill"
            onPress={() => onOpen(bill)}
            style={({ pressed }) => ({
              padding: theme.spacing.md,
              gap: 2,
              borderRadius: theme.radius.md,
              backgroundColor: pressed ? theme.colors.surfaceActive : theme.colors.surfaceAlt,
            })}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing.md }}>
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                Bill {bill.bill_no}
              </Text>
              <Text variant="bodyStrong" tone="primary" numeric>
                {formatCurrency(bill.amount)}
              </Text>
            </View>
            <Text variant="caption" tone="muted">
              {lookups.vendorName(bill.party_id)} · {formatDate(bill.bill_date)}
            </Text>
            <Text variant="caption" tone="muted" numeric>
              {formatNumber(bill.total_bags)} bags · {kg(bill.bill_weight)} · {kg(average)} per bag ·{' '}
              {formatCurrency(bill.rate)}/kg
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
