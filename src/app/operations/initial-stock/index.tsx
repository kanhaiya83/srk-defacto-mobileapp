import { useRouter } from 'expo-router';
import { useState } from 'react';

import { originSourceLabel, useInitialStocks, type InitialStockEntry } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ActionSheet, Fab, ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Header, Screen } from '@/components/ui/screen';
import { useListMemos } from '@/features/memos/scope-memos';
import { useMasterLookups } from '@/features/operations/lookups';
import { DeleteInitialStock } from '@/features/stock/delete-initial-stock';
import { entryTitle, gradesOf, ORIGINS, stockNo, totalsOf } from '@/features/stock/initial-stock';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useFieldFilters } from '@/hooks/use-field-filters';
import { useModulePermissions } from '@/hooks/use-permissions';
import { formatCurrency, formatDate, formatNumber, refId } from '@/lib/format';

/** Stock there was before the app was used: one entry per old lot, with a line for each grade. */
export default function InitialStockScreen() {
  const router = useRouter();
  const lookups = useMasterLookups();
  const { canCreate, canUpdate, canDelete } = useModulePermissions('initial-stock');
  const dateFilter = useDateRangeFilter({ storageKey: 'initial-stock', fields: entryDateFields('Stock date') });
  const list = useInitialStocks(dateFilter.query);
  const entries = list.data ?? [];
  const [menuFor, setMenuFor] = useState<InitialStockEntry | null>(null);
  const [deleting, setDeleting] = useState<InitialStockEntry | null>(null);
  const { memosOf, memoSheet } = useListMemos(
    'INITIAL_STOCK',
    entries.map((entry) => entry._id)
  );

  const commodityOf = (entry: InitialStockEntry) => lookups.commodityName(refId(entry.commodity_id));
  const companyOf = (entry: InitialStockEntry) => lookups.companyName(refId(entry.company_id));
  const groupOf = (entry: InitialStockEntry) => lookups.companyGroupName(refId(entry.company_group_id));
  const placeOf = (entry: InitialStockEntry) =>
    [
      lookups.locationName(refId(entry.location_id)),
      lookups.subLocationName(refId(entry.location_id), entry.sub_location_id),
    ].join(' › ');
  const gradesIn = (entry: InitialStockEntry) => gradesOf(entry, (id) => lookups.gradeName(id));

  const filters = useFieldFilters<InitialStockEntry>([
    {
      key: 'group',
      label: 'Company group',
      options: lookups.companyGroupOptions,
      of: (entry) => [refId(entry.company_group_id)],
    },
    {
      key: 'commodity',
      label: 'Commodity',
      options: lookups.commodityOptions,
      of: (entry) => [refId(entry.commodity_id)],
    },
    {
      key: 'location',
      label: 'Warehouse',
      options: lookups.locationOptions,
      of: (entry) => [refId(entry.location_id)],
    },
    { key: 'source', label: 'Source', options: ORIGINS, of: (entry) => [entry.source] },
  ]);

  return (
    <Screen>
      <Header title="Initial Stock" subtitle="Stock from before the app" />
      <ListBody<InitialStockEntry>
        items={filters.apply(entries)}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(entry) => entry._id}
        dateFilter={dateFilter}
        fieldFilters={filters}
        noun="entries"
        searchPlaceholder="Search lot number, IS number, remarks…"
        searchFields={(entry) => [
          entry.lot_ref,
          stockNo(entry),
          entry.remarks,
          ...entry.lines.map((line) => line.remarks),
          commodityOf(entry),
          companyOf(entry),
        ]}
        sorts={[
          { key: 'no', label: 'Entry number', kind: 'number', value: (entry) => entry.stock_no },
          { key: 'lot', label: 'Lot number', value: (entry) => entry.lot_ref },
          { key: 'date', label: 'Date', kind: 'date', value: (entry) => entry.date },
          { key: 'commodity', label: 'Commodity', value: commodityOf },
          { key: 'company', label: 'Company', value: (entry) => `${groupOf(entry)} ${companyOf(entry)}` },
          { key: 'place', label: 'Warehouse', value: placeOf },
          { key: 'grades', label: 'Grades', kind: 'number', value: (entry) => entry.lines.length },
          { key: 'bags', label: 'Bags', kind: 'number', value: (entry) => totalsOf(entry).bags },
          { key: 'used', label: 'Bags used', kind: 'number', value: (entry) => totalsOf(entry).used },
          { key: 'weight', label: 'Weight', kind: 'number', value: (entry) => totalsOf(entry).weight },
          { key: 'amount', label: 'Amount', kind: 'number', value: (entry) => totalsOf(entry).amount },
          { key: 'source', label: 'Source', value: (entry) => originSourceLabel(entry.source) },
          { key: 'updated', label: 'Updated', kind: 'date', value: (entry) => entry.updatedAt },
        ]}
        summary={(visible) => totalsOf({ lines: visible.flatMap((entry) => entry.lines) })}
        emptyTitle="No initial stock yet"
        emptyDescription="Enter the stock that was in the warehouse before the app was used."
        emptyActionLabel={canCreate ? 'New initial stock' : undefined}
        onEmptyAction={() => router.push('/operations/initial-stock/form')}
        renderItem={(entry) => {
          const totals = totalsOf(entry);
          return (
            <RecordCard
              title={entryTitle(entry)}
              subtitle={[formatDate(entry.date), commodityOf(entry), originSourceLabel(entry.source)]
                .filter(Boolean)
                .join(' · ')}
              badges={
                totals.used > 0 ? [{ label: `${formatNumber(totals.used)} bags used`, tone: 'warning' }] : undefined
              }
              fields={[
                { label: 'Company', value: companyOf(entry) },
                { label: 'Company group', value: groupOf(entry) },
                { label: 'Warehouse', value: placeOf(entry) },
                {
                  label: entry.lines.length === 1 ? 'Grade' : `${entry.lines.length} grades`,
                  value: gradesIn(entry)
                    .map(({ name }) => name)
                    .join(', '),
                },
                { label: 'Quantity', value: `${formatNumber(totals.bags)} bags, ${formatNumber(totals.weight)} kg` },
                { label: 'Amount', value: formatCurrency(totals.amount), emphasis: true },
              ]}
              memos={memosOf(entry._id, entryTitle(entry), gradesIn(entry))}
              onPress={() => router.push(`/operations/initial-stock/${entry._id}`)}
              onMenu={canUpdate || canDelete ? () => setMenuFor(entry) : undefined}
            />
          );
        }}
      />
      {canCreate && <Fab label="New initial stock" onPress={() => router.push('/operations/initial-stock/form')} />}
      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor ? entryTitle(menuFor) : ''}
        actions={
          menuFor
            ? [
                ...(canUpdate
                  ? [
                      {
                        label: 'Edit',
                        icon: 'create-outline' as const,
                        onPress: () => router.push(`/operations/initial-stock/form?id=${menuFor._id}`),
                      },
                    ]
                  : []),
                ...(canDelete
                  ? [
                      {
                        label: 'Delete',
                        icon: 'trash-outline' as const,
                        tone: 'danger' as const,
                        onPress: () => setDeleting(menuFor),
                      },
                    ]
                  : []),
              ]
            : []
        }
      />
      <DeleteInitialStock entry={deleting} onClose={() => setDeleting(null)} />
      {memoSheet}
    </Screen>
  );
}
