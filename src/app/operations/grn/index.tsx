import { useRouter } from 'expo-router';
import { useState } from 'react';

import {
  useDeleteGenerateGrnEntry,
  useGenerateGrnEntries,
  useInwardWeighBridgeEntries,
  type GenerateGrnEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ActionSheet, Fab, ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Header, Screen } from '@/components/ui/screen';
import { ConfirmSheet } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { useListMemos } from '@/features/memos/scope-memos';
import { gradesOfGrn } from '@/features/memos/scopes';
import { bagsShort, bagsUsedIn, GRN_LOCKED } from '@/features/operations/grn';
import { useGrnDocument } from '@/features/operations/grn-print';
import { useMasterLookups } from '@/features/operations/lookups';
import { usePrint } from '@/features/print/print-buttons';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useModulePermissions, usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatDate, formatNumber } from '@/lib/format';
import { wbiOfGrn } from '@/lib/grn-wbi';

type Filter = 'all' | 'short' | 'complete';

/**
 * GRN list. A GRN that does not add up to its weigh-in is the one someone has
 * to go and fix, so those can be filtered and are marked on the row.
 */
export default function GrnListScreen() {
  const router = useRouter();
  const { can } = usePermissions();
  const { canCreate, canUpdate, canDelete } = useModulePermissions('grn');
  const lookups = useMasterLookups();
  const dateFilter = useDateRangeFilter({ storageKey: 'grn', fields: entryDateFields('GRN date') });
  const list = useGenerateGrnEntries(dateFilter.query);
  const { data: wbis } = useInwardWeighBridgeEntries(null, can('wbi:read'));
  const remove = useDeleteGenerateGrnEntry();
  const documentOf = useGrnDocument(lookups, wbis);
  const { run } = usePrint();

  const [filter, setFilter] = useState<Filter>('all');
  const [menuFor, setMenuFor] = useState<GenerateGrnEntry | null>(null);
  const [deleteFor, setDeleteFor] = useState<GenerateGrnEntry | null>(null);

  const entries = list.data ?? [];
  const { memosOf, memoSheet } = useListMemos(
    'GRN',
    entries.map((grn) => grn._id)
  );
  const short = entries.filter((grn) => bagsShort(grn) > 0).length;
  const items = filter === 'all' ? entries : entries.filter((grn) => bagsShort(grn) > 0 === (filter === 'short'));

  const vehicleOf = (grn: GenerateGrnEntry) => wbiOfGrn(wbis, grn)?.vehicle_no;
  const gradesOf = (grn: GenerateGrnEntry) =>
    [...new Set((grn.entries ?? []).map((line) => lookups.gradeName(line.grade_id)))].join(', ');
  const open = (id: string) => router.push(`/operations/grn/${id}`);
  const add = canCreate ? () => router.push('/operations/grn/form') : undefined;

  const handleDelete = async () => {
    if (!deleteFor) return;
    try {
      await remove.mutateAsync(deleteFor._id);
      toast.success(`GRN ${deleteFor.grn_id} deleted`);
      setDeleteFor(null);
    } catch (error) {
      toastApiError(error, 'Could not delete the GRN');
    }
  };

  return (
    <Screen>
      <Header title="GRN Entries" subtitle="Goods received against weigh-ins" />

      <ListBody<GenerateGrnEntry, Filter>
        items={items}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(item) => item._id}
        dateFilter={dateFilter}
        noun="GRN entries"
        searchFields={(item) => [
          item.grn_id,
          item.wbi_id,
          vehicleOf(item),
          formatDate(item.date),
          gradesOf(item),
          ...(item.entries ?? []).map((line) => lookups.commodityName(line.commodity_id)),
        ]}
        searchPlaceholder="Search GRN, WBI, vehicle, grade…"
        filters={[
          { value: 'all', label: 'All', count: entries.length },
          { value: 'short', label: 'Bags short', count: short },
          { value: 'complete', label: 'Complete', count: entries.length - short },
        ]}
        filterValue={filter}
        onFilterChange={setFilter}
        sorts={[
          { key: 'grn_id', label: 'GRN ID', kind: 'number', value: (item) => Number(item.grn_id) || item.grn_id },
          { key: 'wbi_id', label: 'WBI ID', kind: 'number', value: (item) => Number(item.wbi_id) || item.wbi_id },
          { key: 'date', label: 'Date', kind: 'date', value: (item) => item.date },
          { key: 'total_bags', label: 'Total bags', kind: 'number', value: (item) => item.total_bags },
          { key: 'used', label: 'Bags used', kind: 'number', value: bagsUsedIn },
          { key: 'short', label: 'Bags short', kind: 'number', value: bagsShort },
          { key: 'entries', label: 'Number of entries', kind: 'number', value: (item) => item.entries?.length ?? 0 },
          { key: 'updated', label: 'Last updated', kind: 'date', value: (item) => item.updatedAt },
        ]}
        emptyTitle="No GRN entries yet"
        emptyDescription="Create one from a weigh bridge entry to receive its goods."
        emptyActionLabel={add && 'New GRN'}
        onEmptyAction={add}
        renderItem={(item) => {
          const missing = bagsShort(item);
          return (
            <RecordCard
              title={`GRN ${item.grn_id}`}
              subtitle={[`WBI ${item.wbi_id}`, vehicleOf(item), formatDate(item.date)].filter(Boolean).join(' · ')}
              badges={[
                missing > 0
                  ? { label: `${formatNumber(missing)} bags short`, tone: 'warning' }
                  : { label: 'Complete', tone: 'success' },
                ...(item.is_mutable ? [] : [{ label: 'In inward entry', tone: 'info' as const }]),
              ]}
              accent={missing > 0 ? 'warning' : undefined}
              fields={[
                { label: 'Total bags', value: formatNumber(item.total_bags) },
                { label: 'Bags used', value: formatNumber(bagsUsedIn(item)), emphasis: true },
                { label: 'Entries', value: item.entries?.length ?? 0 },
                { label: 'Grades', value: gradesOf(item) },
              ]}
              onPress={() => open(item._id)}
              onMenu={() => setMenuFor(item)}
              memos={memosOf(item._id, `GRN ${item.grn_id}`, gradesOfGrn(item.entries, lookups.gradeName))}
            />
          );
        }}
      />

      {add && <Fab onPress={add} label="New GRN" />}

      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor ? `GRN ${menuFor.grn_id}` : undefined}
        actions={[
          { label: 'View details', icon: 'eye-outline', onPress: () => menuFor && open(menuFor._id) },
          {
            label: 'Print',
            icon: 'print-outline',
            onPress: () => menuFor && void run('print', () => documentOf(menuFor)),
          },
          {
            label: 'Edit',
            icon: 'create-outline',
            disabled: !canUpdate || !(menuFor?.is_mutable ?? true),
            disabledReason: canUpdate ? GRN_LOCKED : 'Your role cannot change this',
            onPress: () => menuFor && router.push(`/operations/grn/form?id=${menuFor._id}`),
          },
          {
            label: 'Delete',
            icon: 'trash-outline',
            tone: 'danger',
            disabled: !canDelete || !(menuFor?.is_deletable ?? true),
            disabledReason: canDelete ? GRN_LOCKED : 'Your role cannot delete this',
            onPress: () => setDeleteFor(menuFor),
          },
        ]}
      />

      <ConfirmSheet
        open={deleteFor !== null}
        onClose={() => setDeleteFor(null)}
        onConfirm={() => void handleDelete()}
        loading={remove.isPending}
        title={deleteFor ? `Delete GRN ${deleteFor.grn_id}?` : ''}
        description="Its entries, photos and notes are deleted with it. The weigh-in stays and can get a new GRN."
      />
      {memoSheet}
    </Screen>
  );
}
