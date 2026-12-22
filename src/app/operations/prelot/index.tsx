import { useRouter } from 'expo-router';
import { useState } from 'react';

import { useDeletePreLot, usePreLots, type PreLot } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ActionSheet, Fab, ListBody } from '@/components/list-screen';
import { ProgressBar } from '@/components/progress-bar';
import { RecordCard } from '@/components/record-card';
import { Header, Screen } from '@/components/ui/screen';
import { ConfirmSheet } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { useListMemos } from '@/features/memos/scope-memos';
import { useMasterLookups } from '@/features/operations/lookups';
import { preLotTotals, statusBadge } from '@/features/stock/lot-figures';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useModulePermissions, usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatDate, formatNumber, refId } from '@/lib/format';
import { preLotStatus } from '@/lib/lot-status';

const statusOf = (preLot: PreLot) => {
  const { bags, consumedBags, weight, consumedWeight } = preLotTotals(preLot);
  return preLotStatus(bags, consumedBags, weight, consumedWeight);
};

type Filter = 'all' | 'open' | 'consumed';

/** Stock set aside for processing, and how much of it the lots have used. */
export default function PreLotListScreen() {
  const router = useRouter();
  const { can } = usePermissions();
  const { canCreate, canUpdate, canDelete } = useModulePermissions('prelot');
  const lookups = useMasterLookups();
  const dateFilter = useDateRangeFilter({ storageKey: 'pre-lots', fields: entryDateFields('Pre-lot date') });
  const list = usePreLots(dateFilter.query);
  const remove = useDeletePreLot();
  const [filter, setFilter] = useState<Filter>('all');
  const [menuFor, setMenuFor] = useState<PreLot | null>(null);
  const [deleteFor, setDeleteFor] = useState<PreLot | null>(null);

  const preLots = list.data ?? [];
  const { memosOf, memoSheet } = useListMemos(
    'PRELOT',
    preLots.map((preLot) => preLot._id)
  );
  const consumed = preLots.filter((preLot) => statusOf(preLot).key === 'consumed');
  const items =
    filter === 'all'
      ? preLots
      : filter === 'consumed'
        ? consumed
        : preLots.filter((preLot) => !consumed.includes(preLot));

  const commodityOf = (preLot: PreLot) => lookups.commodityName(refId(preLot.commodity_id));
  const groupOf = (preLot: PreLot) => lookups.companyGroupName(refId(preLot.company_group_id));
  const open = (id: string) => router.push(`/operations/prelot/${id}`);
  const add = canCreate ? () => router.push('/operations/prelot/form') : undefined;

  const handleDelete = async () => {
    if (!deleteFor) return;
    try {
      await remove.mutateAsync(deleteFor._id);
      toast.success(`Pre-Lot #${deleteFor.prelot_no} deleted`);
      setDeleteFor(null);
    } catch (error) {
      toastApiError(error, 'Could not delete the pre-lot');
    }
  };

  return (
    <Screen>
      <Header title="Pre-Lot" subtitle="Stock set aside for processing" />
      <ListBody<PreLot, Filter>
        items={items}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(preLot) => preLot._id}
        dateFilter={dateFilter}
        noun="pre-lots"
        searchPlaceholder="Search pre-lot, commodity, entry…"
        searchFields={(preLot) => [
          `#${preLot.prelot_no}`,
          commodityOf(preLot),
          groupOf(preLot),
          formatDate(preLot.date),
          preLot.remarks,
          ...(preLot.allocations ?? []).map((row) => `#${row.entry_no}`),
        ]}
        filters={[
          { value: 'all', label: 'All', count: preLots.length },
          { value: 'open', label: 'With stock left', count: preLots.length - consumed.length },
          { value: 'consumed', label: 'Fully consumed', count: consumed.length },
        ]}
        filterValue={filter}
        onFilterChange={setFilter}
        sorts={[
          { key: 'no', label: 'Pre-lot number', kind: 'number', value: (preLot) => preLot.prelot_no },
          { key: 'date', label: 'Date', kind: 'date', value: (preLot) => preLot.date },
          { key: 'bags', label: 'Bags allocated', kind: 'number', value: (preLot) => preLotTotals(preLot).bags },
          { key: 'pending', label: 'Bags pending', kind: 'number', value: (preLot) => statusOf(preLot).pendingBags },
        ]}
        summary={(visible) => {
          const totals = visible.map(preLotTotals);
          return {
            title: 'Allocated',
            bags: totals.reduce((sum, item) => sum + item.bags, 0),
            weight: totals.reduce((sum, item) => sum + item.weight, 0),
            amount: totals.reduce((sum, item) => sum + item.value, 0),
          };
        }}
        emptyTitle="No pre-lots yet"
        emptyDescription="Set stock aside for processing by adding it to a pre-lot."
        emptyActionLabel={add && 'New pre-lot'}
        onEmptyAction={add}
        renderItem={(preLot) => {
          const totals = preLotTotals(preLot);
          const status = statusOf(preLot);
          return (
            <RecordCard
              title={`Pre-Lot #${preLot.prelot_no}`}
              subtitle={[
                formatDate(preLot.date),
                commodityOf(preLot),
                groupOf(preLot),
                `${totals.entries} ${totals.entries === 1 ? 'entry' : 'entries'}`,
              ].join(' · ')}
              badges={[statusBadge(status, true)]}
              fields={[
                { label: 'Allocated', value: `${formatNumber(totals.bags)} bags, ${formatNumber(totals.weight)} kg` },
                {
                  label: 'Not in a lot',
                  value: `${formatNumber(status.pendingBags)} bags, ${formatNumber(status.pendingWeight)} kg`,
                  emphasis: true,
                },
                {
                  label: 'Average rate',
                  value: `${formatCurrency(totals.weight ? totals.value / totals.weight : preLot.avg_input_rate)}/kg`,
                },
                { label: 'Value', value: formatCurrency(totals.value) },
              ]}
              footer={<ProgressBar value={status.pct / 100} label={`${Math.round(status.pct)}% consumed by lots`} />}
              onPress={() => open(preLot._id)}
              onMenu={() => setMenuFor(preLot)}
              memos={memosOf(preLot._id, `Pre-Lot #${preLot.prelot_no}`)}
            />
          );
        }}
      />
      {add && <Fab onPress={add} label="New pre-lot" />}

      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor ? `Pre-Lot #${menuFor.prelot_no}` : undefined}
        actions={[
          { label: 'View details', icon: 'eye-outline', onPress: () => menuFor && open(menuFor._id) },
          {
            label: 'Create lot',
            icon: 'cube-outline',
            disabled: !can('lot:create'),
            disabledReason: 'Your role cannot create lots',
            onPress: () => menuFor && router.push(`/operations/lot/form?prelotId=${menuFor._id}`),
          },
          {
            label: 'Edit',
            icon: 'create-outline',
            disabled: !canUpdate,
            disabledReason: 'Your role cannot change this',
            onPress: () => menuFor && router.push(`/operations/prelot/form?id=${menuFor._id}`),
          },
          {
            label: 'Delete',
            icon: 'trash-outline',
            tone: 'danger',
            disabled: !canDelete,
            disabledReason: 'Your role cannot delete this',
            onPress: () => setDeleteFor(menuFor),
          },
        ]}
      />
      <ConfirmSheet
        open={deleteFor !== null}
        onClose={() => setDeleteFor(null)}
        onConfirm={() => void handleDelete()}
        loading={remove.isPending}
        title={deleteFor ? `Delete Pre-Lot #${deleteFor.prelot_no}?` : ''}
        description="Its stock goes back to the inventory. A pre-lot that lots were made from cannot be deleted."
      />
      {memoSheet}
    </Screen>
  );
}
