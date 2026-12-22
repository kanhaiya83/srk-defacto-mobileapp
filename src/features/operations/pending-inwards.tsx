import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { goodsFilters } from './goods-filters';
import { bagsShort } from './grn';
import { GRN_STAGE, grnBilling, inwardBlockedBy, type GrnBilling } from './inward';
import type { MasterLookups } from './lookups';
import {
  useAllBillAssignments,
  useBillEntries,
  useCreateInwardEntry,
  useGenerateGrnEntries,
  useInwardEntries,
  useInwardWeighBridgeEntries,
  type GenerateGrnEntry,
  type InwardEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ListBody } from '@/components/list-screen';
import { ProgressBar } from '@/components/progress-bar';
import { RecordCard } from '@/components/record-card';
import { Button } from '@/components/ui/button';
import { ConfirmSheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { useListMemos } from '@/features/memos/scope-memos';
import { gradesOfGrn } from '@/features/memos/scopes';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useFieldFilters } from '@/hooks/use-field-filters';
import { usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatDate, formatNumber } from '@/lib/format';
import { wbiOfGrn } from '@/lib/grn-wbi';
import { useTheme } from '@/theme';

type Row = { grn: GenerateGrnEntry; billing: GrnBilling };

/**
 * GRNs with every bag accounted for that are not yet in stock, and what each
 * is waiting for: its bills, their assignment, or just the last tap.
 */
export function PendingInwards({ lookups, header }: { lookups: MasterLookups; header: React.ReactNode }) {
  const theme = useTheme();
  const router = useRouter();
  const { can } = usePermissions();
  const canBill = can('billing:read');

  // Only the GRNs are narrowed by date. Bills, assignments and inwards decide
  // whether a GRN is still pending, so those are always complete.
  const dateFilter = useDateRangeFilter({ storageKey: 'inward', fields: entryDateFields('GRN date') });
  const grns = useGenerateGrnEntries(dateFilter.query);
  const bills = useBillEntries(canBill);
  const assignments = useAllBillAssignments(canBill);
  const inwards = useInwardEntries();
  const { data: wbis } = useInwardWeighBridgeEntries(null, can('wbi:read'));
  const { creating, create, confirmSheet } = useCreateInward();

  const rows = useMemo<Row[]>(
    () =>
      (grns.data ?? [])
        .filter((grn) => grn.total_bags > 0 && bagsShort(grn) === 0)
        .map((grn) => ({
          grn,
          billing: grnBilling(grn, bills.data ?? [], assignments.data ?? [], inwards.data ?? []),
        }))
        .filter(({ billing }) => billing.stage !== 'done'),
    [grns.data, bills.data, assignments.data, inwards.data]
  );

  const filters = useFieldFilters<Row>(
    goodsFilters(lookups, ({ grn, billing }) => [
      ...billing.bills.map((bill) => ({ company: bill.company_id })),
      ...(grn.entries ?? []).map((line) => ({
        commodity: line.commodity_id,
        grade: line.grade_id,
        location: line.location_id,
        subLocation: line.sub_location_id,
      })),
    ])
  );
  const { memosOf, memoSheet } = useListMemos(
    'GRN',
    rows.map(({ grn }) => grn._id)
  );

  const sources = canBill ? [grns, bills, assignments, inwards] : [grns, inwards];
  const failed = sources.find((source) => source.isError);
  const vehicle = (grn: GenerateGrnEntry) => wbiOfGrn(wbis, grn)?.vehicle_no;

  return (
    <>
      <ListBody<Row>
        header={header}
        items={filters.apply(rows)}
        isLoading={sources.some((source) => source.isLoading)}
        isError={Boolean(failed)}
        errorMessage={failed ? getErrorMessage(failed.error) : undefined}
        onRefresh={() => sources.forEach((source) => void source.refetch())}
        refreshing={sources.some((source) => source.isRefetching)}
        keyExtractor={({ grn }) => grn._id}
        recencyKey={({ grn }) => grn.createdAt}
        dateFilter={dateFilter}
        fieldFilters={filters}
        noun="pending GRNs"
        searchPlaceholder="Search GRN, vehicle, bill, grade…"
        searchFields={({ grn, billing }) => [
          `GRN ${grn.grn_id}`,
          vehicle(grn),
          ...billing.bills.flatMap((bill) => [bill.bill_no, lookups.vendorName(bill.party_id)]),
          ...(grn.entries ?? []).flatMap((line) => [
            lookups.commodityName(line.commodity_id),
            lookups.gradeName(line.grade_id),
          ]),
        ]}
        sorts={[
          { key: 'date', label: 'GRN date', kind: 'date', value: ({ grn }) => grn.date },
          { key: 'bags', label: 'Bags', kind: 'number', value: ({ grn }) => grn.total_bags },
          { key: 'pending', label: 'Bags without a bill', kind: 'number', value: ({ billing }) => billing.pending },
        ]}
        emptyTitle="Nothing pending"
        emptyDescription="A GRN appears here once all its bags are entered, until its stock is created."
        renderItem={({ grn, billing }) => {
          const blocked = inwardBlockedBy(billing);
          const title = `GRN ${grn.grn_id}`;
          return (
            <RecordCard
              title={title}
              subtitle={[vehicle(grn) || 'No vehicle', formatDate(grn.date)].join(' · ')}
              badges={canBill ? [GRN_STAGE[billing.stage]] : undefined}
              accent={canBill ? GRN_STAGE[billing.stage].tone : undefined}
              fields={[
                { label: 'Bags', value: formatNumber(grn.total_bags), emphasis: true },
                { label: 'Bills', value: canBill ? billing.bills.length : null },
                {
                  label: 'Goods',
                  value: [...new Set((grn.entries ?? []).map((line) => lookups.gradeName(line.grade_id)))].join(', '),
                },
                { label: 'Entries', value: grn.entries?.length ?? 0 },
              ]}
              memos={memosOf(grn._id, title, gradesOfGrn(grn.entries, lookups.gradeName))}
              onPress={() =>
                router.push(canBill ? `/operations/inward-entry/billing/${grn._id}` : `/operations/grn/${grn._id}`)
              }
              footer={
                canBill && (
                  <View style={{ gap: theme.spacing.md }}>
                    <ProgressBar
                      value={billing.progress}
                      label={`${formatNumber(billing.bags)} of ${formatNumber(grn.total_bags)} bags billed`}
                    />
                    {billing.stage === 'ready' && can('inward-entry:create') ? (
                      <Button
                        label="Create inward"
                        accessibilityLabel={`Create inward for ${title}`}
                        icon="download-outline"
                        size="sm"
                        fullWidth
                        loading={creating === grn._id}
                        onPress={() => create(grn)}
                      />
                    ) : (
                      <>
                        {!!blocked && (
                          <Text variant="caption" tone="muted">
                            {blocked}
                          </Text>
                        )}
                        <Button
                          label="Bills and assignment"
                          accessibilityLabel={`Bills and assignment of ${title}`}
                          variant="outline"
                          size="sm"
                          fullWidth
                          onPress={() => router.push(`/operations/inward-entry/billing/${grn._id}`)}
                        />
                      </>
                    )}
                  </View>
                )
              }
            />
          );
        }}
      />
      {confirmSheet}
      {memoSheet}
    </>
  );
}

/** Asks, then turns a GRN's assigned bills into stock. */
export function useCreateInward(onCreated?: () => void) {
  const mutation = useCreateInwardEntry();
  const [grn, setGrn] = useState<Pick<GenerateGrnEntry, '_id' | 'grn_id'> | null>(null);

  const run = async () => {
    if (!grn) return;
    try {
      await mutation.mutateAsync({ grn_id: grn._id } as InwardEntry);
      toast.success('Inward created', { description: `GRN ${grn.grn_id} is now in stock` });
      setGrn(null);
      onCreated?.();
    } catch (error) {
      toastApiError(error, 'Could not create the inward');
    }
  };

  return {
    creating: mutation.isPending ? grn?._id : undefined,
    create: (item: Pick<GenerateGrnEntry, '_id' | 'grn_id'>) => setGrn(item),
    confirmSheet: (
      <ConfirmSheet
        open={grn !== null}
        onClose={() => setGrn(null)}
        onConfirm={() => void run()}
        loading={mutation.isPending}
        icon="download-outline"
        tone="primary"
        title={grn ? `Create inward for GRN ${grn.grn_id}?` : ''}
        description="Its goods go into stock as the bills are assigned. The bills' quantities, amounts and assignments cannot be changed after this."
        confirmLabel="Create inward"
      />
    ),
  };
}
