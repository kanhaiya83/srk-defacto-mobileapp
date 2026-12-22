import { useRouter } from 'expo-router';
import { useState } from 'react';

import { isDispatched, outwardOnTruck, WBO_LOCKED, wboStatus } from './wbo';
import {
  useDeleteOutwardWeighBridgeEntry,
  useOutwardWeighBridgeEntries,
  type OutwardWeighBridgeEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ActionSheet, Fab, ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Button } from '@/components/ui/button';
import { Header, Screen } from '@/components/ui/screen';
import { ConfirmSheet } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { useListMemos } from '@/features/memos/scope-memos';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useModulePermissions, usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatDate, formatNumber } from '@/lib/format';

type Filter = 'pending' | 'sent' | 'all';

const kg = (value?: number) => (value ? `${formatNumber(value)} kg` : null);

/**
 * Outward weigh bridge entries, at either end of a truck's visit.
 *
 * `empty` is where trucks are weighed in, before loading. `loaded` sends them
 * off: it opens on the trucks still being loaded, to give each its outward and
 * loaded weight.
 */
export function WboList({ stage }: { stage: 'empty' | 'loaded' }) {
  const leaving = stage === 'loaded';
  const router = useRouter();
  const { can } = usePermissions();
  const { canCreate, canUpdate, canDelete } = useModulePermissions('wbo');
  const dateFilter = useDateRangeFilter({ storageKey: `wbo-${stage}`, fields: entryDateFields('WBO date') });
  const list = useOutwardWeighBridgeEntries(dateFilter.query);
  const remove = useDeleteOutwardWeighBridgeEntry();

  const [filter, setFilter] = useState<Filter>('pending');
  const [menuFor, setMenuFor] = useState<OutwardWeighBridgeEntry | null>(null);
  const [deleteFor, setDeleteFor] = useState<OutwardWeighBridgeEntry | null>(null);

  const entries = list.data ?? [];
  const { memosOf, memoSheet } = useListMemos(
    'WBO',
    entries.map((entry) => entry._id)
  );
  const pending = entries.filter((entry) => !isDispatched(entry)).length;
  const items =
    !leaving || filter === 'all' ? entries : entries.filter((entry) => isDispatched(entry) === (filter === 'sent'));

  const load = (entry: OutwardWeighBridgeEntry) => router.push(`/operations/wbo/form?mode=loaded&id=${entry._id}`);
  // Loading a truck means choosing its outward.
  const canLoad = canUpdate && can('outward:read');
  const add = !leaving && canCreate ? () => router.push('/operations/wbo/form') : undefined;

  const handleDelete = async () => {
    if (!deleteFor) return;
    try {
      await remove.mutateAsync(deleteFor._id);
      toast.success(`WBO ${deleteFor.wbo_id} deleted`);
      setDeleteFor(null);
    } catch (error) {
      toastApiError(error, 'Could not delete the entry');
    }
  };

  return (
    <Screen>
      <Header
        title={leaving ? 'WBO Loaded' : 'WBO Empty'}
        subtitle={
          !leaving
            ? 'Empty vehicles weighed before loading'
            : !list.data
              ? 'Weigh loaded vehicles out'
              : pending > 0
                ? `${pending} awaiting load`
                : 'Every vehicle has left'
        }
      />
      <ListBody<OutwardWeighBridgeEntry, Filter>
        items={items}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(item) => item._id}
        dateFilter={dateFilter}
        noun="weigh bridge entries"
        searchPlaceholder="Search WBO, vehicle, outward…"
        searchFields={(item) => [
          item.wbo_id,
          item.slip_number,
          item.vehicle_no,
          item.driver_name,
          item.mobile_no,
          outwardOnTruck(item),
        ]}
        filters={
          leaving
            ? [
                { value: 'pending', label: 'Awaiting load', count: pending },
                { value: 'sent', label: 'Dispatched', count: entries.length - pending },
                { value: 'all', label: 'All', count: entries.length },
              ]
            : undefined
        }
        filterValue={leaving ? filter : undefined}
        onFilterChange={setFilter}
        sorts={[
          { key: 'wbo_id', label: 'WBO ID', kind: 'number', value: (item) => Number(item.wbo_id) || item.wbo_id },
          { key: 'date', label: 'Date', kind: 'date', value: (item) => item.date },
          { key: 'slip', label: 'Slip number', value: (item) => item.slip_number },
          { key: 'vehicle', label: 'Vehicle no', value: (item) => item.vehicle_no },
          { key: 'driver', label: 'Driver', value: (item) => item.driver_name },
          { key: 'outward', label: 'Outward', kind: 'number', value: (item) => item.outward_id?.outward_no ?? null },
          { key: 'empty', label: 'Empty weight', kind: 'number', value: (item) => item.empty_weight },
          { key: 'loaded', label: 'Loaded weight', kind: 'number', value: (item) => item.weight_fully_loaded },
          { key: 'net', label: 'Net weight', kind: 'number', value: (item) => item.net_weight },
          { key: 'updated', label: 'Last updated', kind: 'date', value: (item) => item.updatedAt },
        ]}
        emptyTitle={leaving && filter === 'pending' && entries.length > 0 ? 'Nothing waiting' : 'No entries yet'}
        emptyDescription={
          !leaving
            ? 'Weigh the first empty vehicle to get started.'
            : entries.length > 0
              ? 'Every vehicle has been loaded and weighed out.'
              : 'Vehicles appear here once they are weighed empty.'
        }
        emptyActionLabel={add && 'New WBO entry'}
        onEmptyAction={add}
        renderItem={(item) => (
          <RecordCard
            title={`WBO ${item.wbo_id}`}
            subtitle={[item.vehicle_no || 'No vehicle', formatDate(item.date), item.driver_name]
              .filter(Boolean)
              .join(' · ')}
            badges={[wboStatus(item)]}
            accent={isDispatched(item) ? undefined : 'warning'}
            fields={[
              { label: 'Slip no', value: item.slip_number },
              { label: 'Outward', value: outwardOnTruck(item) },
              { label: 'Empty', value: kg(item.empty_weight), emphasis: !leaving },
              { label: 'Loaded', value: kg(item.weight_fully_loaded) },
              { label: 'Net', value: kg(item.net_weight), emphasis: leaving },
              { label: 'Mobile', value: item.mobile_no },
            ]}
            onPress={() => router.push(`/operations/wbo/${item._id}`)}
            onMenu={() => setMenuFor(item)}
            memos={memosOf(item._id, `WBO ${item.wbo_id}`)}
            footer={
              leaving && canLoad && !isDispatched(item) && item.is_mutable ? (
                <Button
                  label="Record loaded weight"
                  accessibilityLabel={`Record loaded weight of WBO ${item.wbo_id}`}
                  size="sm"
                  icon="speedometer-outline"
                  fullWidth
                  onPress={() => load(item)}
                />
              ) : undefined
            }
          />
        )}
      />
      {add && <Fab onPress={add} label="Weigh empty" />}

      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor ? `WBO ${menuFor.wbo_id}` : undefined}
        actions={[
          {
            label: 'View details',
            icon: 'eye-outline',
            onPress: () => menuFor && router.push(`/operations/wbo/${menuFor._id}`),
          },
          {
            label: 'Edit',
            icon: 'create-outline',
            disabled: !(leaving ? canLoad : canUpdate) || !menuFor?.is_mutable,
            disabledReason: !canUpdate
              ? 'Your role cannot change this'
              : menuFor?.is_mutable
                ? 'Your role cannot see outwards'
                : WBO_LOCKED,
            onPress: () => menuFor && (leaving ? load(menuFor) : router.push(`/operations/wbo/form?id=${menuFor._id}`)),
          },
          {
            label: 'Delete',
            icon: 'trash-outline',
            tone: 'danger',
            disabled: !canDelete || !menuFor?.is_deletable,
            disabledReason: canDelete ? 'Locked — this entry can no longer be deleted' : 'Your role cannot delete this',
            onPress: () => setDeleteFor(menuFor),
          },
        ]}
      />
      <ConfirmSheet
        open={deleteFor !== null}
        onClose={() => setDeleteFor(null)}
        onConfirm={() => void handleDelete()}
        loading={remove.isPending}
        title={deleteFor ? `Delete WBO ${deleteFor.wbo_id}?` : ''}
        description="Its photos and notes are deleted with it."
      />
      {memoSheet}
    </Screen>
  );
}
