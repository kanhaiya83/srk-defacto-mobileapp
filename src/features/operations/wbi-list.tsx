import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useMasterLookups } from './lookups';
import { canEditWbi, isWeighed, WBI_LOCKED, wbiStatus } from './wbi';
import {
  useDeleteInwardWeighBridgeEntry,
  useInwardWeighBridgeEntries,
  useUpdateInwardWeighBridgeEntry,
  type InwardWeighBridgeEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ActionSheet, Fab, ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Button } from '@/components/ui/button';
import { Field, NumberInput } from '@/components/ui/field';
import { Callout, DetailRow } from '@/components/ui/misc';
import { Header, Screen } from '@/components/ui/screen';
import { ConfirmSheet, Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { useListMemos } from '@/features/memos/scope-memos';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useModulePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { EM_DASH, formatDate, formatNumber } from '@/lib/format';

type Filter = 'pending' | 'weighed' | 'all';

const kg = (value: number) => `${formatNumber(value)} kg`;

/**
 * Weigh bridge entries, at either end of a truck's visit.
 *
 * `loaded` is where trucks are weighed in. `empty` closes them out: it opens on
 * the trucks still waiting, and recording a weight is one tap and one number,
 * because it is done standing at the weigh bridge.
 */
export function WbiList({ stage }: { stage: 'loaded' | 'empty' }) {
  const closing = stage === 'empty';
  const router = useRouter();
  const lookups = useMasterLookups();
  const dateFilter = useDateRangeFilter({
    storageKey: closing ? 'wbi-final' : 'wbi-initial',
    fields: entryDateFields('WBI date'),
  });
  const list = useInwardWeighBridgeEntries(dateFilter.query);
  const remove = useDeleteInwardWeighBridgeEntry();
  const { canCreate, canUpdate, canDelete } = useModulePermissions('wbi');

  const [filter, setFilter] = useState<Filter>('pending');
  const [menuFor, setMenuFor] = useState<InwardWeighBridgeEntry | null>(null);
  const [deleteFor, setDeleteFor] = useState<InwardWeighBridgeEntry | null>(null);
  const [weighing, setWeighing] = useState<InwardWeighBridgeEntry | null>(null);

  const entries = list.data ?? [];
  const { memosOf, memoSheet } = useListMemos(
    'WBI',
    entries.map((entry) => entry._id)
  );
  const pending = entries.filter((entry) => !isWeighed(entry)).length;
  const items =
    !closing || filter === 'all' ? entries : entries.filter((entry) => isWeighed(entry) === (filter === 'weighed'));

  const commodities = (entry: InwardWeighBridgeEntry) =>
    (entry.commodity_ids ?? []).map((id) => lookups.commodityName(id)).join(', ');
  const openForm = (id?: string) =>
    router.push(`/operations/wbi/form?mode=${closing ? 'final' : 'initial'}${id ? `&id=${id}` : ''}`);

  const handleDelete = async () => {
    if (!deleteFor) return;
    try {
      await remove.mutateAsync(deleteFor._id);
      toast.success(`WBI ${deleteFor.wbi_id} deleted`);
      setDeleteFor(null);
    } catch (error) {
      toastApiError(error, 'Could not delete the entry');
    }
  };

  const add = !closing && canCreate ? () => openForm() : undefined;

  return (
    <Screen>
      <Header
        title={closing ? 'WBI Empty' : 'WBI Loaded'}
        subtitle={
          !list.data
            ? closing
              ? 'Record empty weights to close out inward vehicles'
              : 'Loaded vehicles weighed in at the gate'
            : closing
              ? pending > 0
                ? `${pending} awaiting empty weight`
                : 'All vehicles closed out'
              : `${entries.length} weigh-ins`
        }
      />

      <ListBody<InwardWeighBridgeEntry, Filter>
        items={items}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(item) => item._id}
        dateFilter={dateFilter}
        noun="weigh bridge entries"
        searchFields={(item) => [
          item.wbi_id,
          item.vehicle_no,
          item.driver_name,
          item.mobile_no,
          item.slip_number,
          lookups.sourceLocationName(item.source_location_id),
          commodities(item),
        ]}
        searchPlaceholder="Search WBI, vehicle, driver…"
        filters={
          closing
            ? [
                { value: 'pending', label: 'Awaiting weight', count: pending },
                { value: 'weighed', label: 'Weighed', count: entries.length - pending },
                { value: 'all', label: 'All', count: entries.length },
              ]
            : undefined
        }
        filterValue={closing ? filter : undefined}
        onFilterChange={setFilter}
        sorts={[
          { key: 'wbi_id', label: 'WBI ID', kind: 'number', value: (item) => Number(item.wbi_id) || item.wbi_id },
          { key: 'date', label: 'Date', kind: 'date', value: (item) => item.date },
          { key: 'vehicle_no', label: 'Vehicle no', value: (item) => item.vehicle_no },
          { key: 'driver_name', label: 'Driver', value: (item) => item.driver_name },
          { key: 'source', label: 'Source', value: (item) => lookups.sourceLocationName(item.source_location_id) },
          { key: 'commodity', label: 'Commodity', value: commodities },
          { key: 'total_bags', label: 'Bags', kind: 'number', value: (item) => item.total_bags },
          { key: 'loaded', label: 'Loaded weight', kind: 'number', value: (item) => item.weight_fully_loaded },
          { key: 'net', label: 'Net weight', kind: 'number', value: (item) => item.net_weight },
          { key: 'updated', label: 'Last updated', kind: 'date', value: (item) => item.updatedAt },
        ]}
        emptyTitle={closing && filter === 'pending' && entries.length > 0 ? 'Nothing waiting' : 'No entries yet'}
        emptyDescription={
          closing
            ? entries.length > 0
              ? 'Every weighed-in vehicle has its empty weight recorded.'
              : 'Entries appear here once vehicles are weighed in.'
            : 'Weigh in the first loaded vehicle to get started.'
        }
        emptyActionLabel={add && 'New WBI entry'}
        onEmptyAction={add}
        renderItem={(item) => {
          const status = wbiStatus(item);
          const weighed = isWeighed(item);
          const weight = (value: number) => (item.no_weighbridge ? '0 kg' : value ? kg(value) : null);
          return (
            <RecordCard
              title={`WBI ${item.wbi_id}`}
              subtitle={[item.vehicle_no || 'No vehicle', formatDate(item.date), item.driver_name]
                .filter(Boolean)
                .join(' · ')}
              badges={[status]}
              accent={weighed ? undefined : 'warning'}
              fields={[
                { label: 'Source', value: lookups.sourceLocationName(item.source_location_id) },
                { label: 'Commodity', value: commodities(item) },
                { label: 'Bags', value: formatNumber(item.total_bags), emphasis: !closing },
                { label: 'Loaded', value: weight(item.weight_fully_loaded) },
                { label: 'Empty', value: weighed ? weight(item.empty_weight) : null },
                { label: 'Net', value: weighed ? weight(item.net_weight) : null, emphasis: closing },
              ]}
              onPress={() => router.push(`/operations/wbi/${item._id}`)}
              onMenu={() => setMenuFor(item)}
              memos={memosOf(item._id, `WBI ${item.wbi_id}`)}
              footer={
                closing && canUpdate && !item.no_weighbridge && canEditWbi(item) ? (
                  <Button
                    label={weighed ? 'Adjust empty weight' : 'Record empty weight'}
                    accessibilityLabel={`${weighed ? 'Adjust' : 'Record'} empty weight of WBI ${item.wbi_id}`}
                    variant={weighed ? 'outline' : 'primary'}
                    size="sm"
                    icon="speedometer-outline"
                    fullWidth
                    onPress={() => setWeighing(item)}
                  />
                ) : undefined
              }
            />
          );
        }}
      />

      {add && <Fab onPress={add} label="Weigh in" />}

      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor ? `WBI ${menuFor.wbi_id}` : undefined}
        actions={[
          {
            label: 'View details',
            icon: 'eye-outline',
            onPress: () => menuFor && router.push(`/operations/wbi/${menuFor._id}`),
          },
          {
            label: 'Edit',
            icon: 'create-outline',
            disabled: !canUpdate || !menuFor || !canEditWbi(menuFor),
            disabledReason: canUpdate ? WBI_LOCKED : 'Your role cannot change this',
            onPress: () => menuFor && openForm(menuFor._id),
          },
          {
            label: 'Delete',
            icon: 'trash-outline',
            tone: 'danger',
            disabled: !canDelete || !menuFor?.is_deletable,
            disabledReason: canDelete ? 'Locked: used in a GRN' : 'Your role cannot delete this',
            onPress: () => setDeleteFor(menuFor),
          },
        ]}
      />

      <ConfirmSheet
        open={deleteFor !== null}
        onClose={() => setDeleteFor(null)}
        onConfirm={() => void handleDelete()}
        loading={remove.isPending}
        title={deleteFor ? `Delete WBI ${deleteFor.wbi_id}?` : ''}
        description="Its photos and notes are deleted with it."
      />

      {weighing && <EmptyWeightSheet key={weighing._id} entry={weighing} onClose={() => setWeighing(null)} />}
      {memoSheet}
    </Screen>
  );
}

function EmptyWeightSheet({ entry, onClose }: { entry: InwardWeighBridgeEntry; onClose: () => void }) {
  const update = useUpdateInwardWeighBridgeEntry();
  const [weight, setWeight] = useState<number | ''>(entry.empty_weight || '');

  const loaded = Number(entry.weight_fully_loaded);
  const problem =
    weight === ''
      ? undefined
      : weight <= 0
        ? 'Empty weight must be more than 0'
        : weight >= loaded
          ? `Empty weight must be less than the loaded weight (${kg(loaded)})`
          : undefined;
  const net = weight === '' || problem ? null : loaded - weight;

  const save = async () => {
    if (net === null) return;
    try {
      await update.mutateAsync({ id: entry._id, data: { empty_weight: Number(weight), net_weight: net } });
      toast.success('Empty weight recorded', { description: `WBI ${entry.wbi_id}, net ${kg(net)}` });
      onClose();
    } catch (error) {
      toastApiError(error, 'Could not save the weight');
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={`WBI ${entry.wbi_id}`}
      subtitle={entry.vehicle_no || undefined}
      footer={
        <>
          <Button label="Cancel" variant="outline" style={{ flex: 1 }} onPress={onClose} />
          <Button
            label="Save weight"
            style={{ flex: 2 }}
            loading={update.isPending}
            disabled={net === null}
            onPress={() => void save()}
          />
        </>
      }
    >
      <SheetBody>
        <View>
          <DetailRow label="Loaded weight" value={kg(loaded)} />
          <DetailRow label="Total bags" value={formatNumber(entry.total_bags)} />
          <DetailRow label="Driver" value={entry.driver_name || EM_DASH} />
        </View>
        <Field label="Empty weight" required error={problem}>
          <NumberInput value={weight} onChangeValue={setWeight} suffix="kg" autoFocus />
        </Field>
        {net !== null && (
          <Callout
            tone="success"
            icon="calculator-outline"
            title={`Net weight ${kg(net)}`}
            description="Loaded minus empty. Saved with the entry."
          />
        )}
        {!entry.is_mutable && (
          <Text variant="caption" tone="muted">
            This entry already has a GRN, so the empty weight cannot be changed once it is saved.
          </Text>
        )}
      </SheetBody>
    </Sheet>
  );
}
