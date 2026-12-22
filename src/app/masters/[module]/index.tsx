import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';

import { getErrorMessage } from '@/api/request';
import { ActionSheet, Fab, ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { EmptyState } from '@/components/ui/feedback';
import { Header, Screen } from '@/components/ui/screen';
import { ConfirmSheet } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { MasterDetailsSheet } from '@/features/masters/master-details';
import { useReferenceNames } from '@/features/masters/reference';
import { getMasterConfig, type MasterConfig } from '@/features/masters/registry';
import { useFlagActions } from '@/features/masters/use-flag-actions';
import { useDeleteResource, useResourceList, type MasterRecord } from '@/features/masters/use-resource';
import { useModulePermissions, usePermissions } from '@/hooks/use-permissions';
import { formatDate } from '@/lib/format';

export default function MasterListRoute() {
  const { module } = useLocalSearchParams<{ module: string }>();
  const config = getMasterConfig(module);

  if (!config) {
    return (
      <Screen>
        <Header title="Not found" />
        <EmptyState
          icon="help-circle-outline"
          title="Unknown master"
          description={`No master is registered for “${module}”.`}
        />
      </Screen>
    );
  }
  return <MasterList key={config.key} config={config} />;
}

/**
 * One screen for all fifteen masters, driven by the registry.
 *
 * Row actions live behind an overflow menu rather than swipe gestures: delete
 * is irreversible here, and a gesture that can be triggered while scrolling is
 * the wrong affordance for it.
 */
function MasterList({ config }: { config: MasterConfig }) {
  const router = useRouter();
  const { can } = usePermissions();
  const permissions = useModulePermissions(config.key);
  const canCreate = permissions.canCreate && !config.editOnly;
  const canUpdate = permissions.canUpdate && (!config.savesTo || can(`${config.savesTo}:update`));
  const canDelete = permissions.canDelete && !config.editOnly;

  const list = useResourceList<MasterRecord>(config.resource);
  const remove = useDeleteResource(config.resource);
  const names = useReferenceNames(config.references ?? []);

  const [parent, setParent] = useState('all');
  const [menuFor, setMenuFor] = useState<MasterRecord | null>(null);
  const [viewFor, setViewFor] = useState<MasterRecord | null>(null);
  const [deleteFor, setDeleteFor] = useState<MasterRecord | null>(null);

  const all = useMemo(() => list.data ?? [], [list.data]);
  const { filterBy } = config;

  // One chip per parent entry that has any rows, with its count.
  const counts = new Map<string, number>();
  if (filterBy) {
    for (const item of all) {
      const id = String(item[filterBy.field] ?? '');
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  const filters =
    filterBy && counts.size > 1
      ? [
          { value: 'all', label: 'All', count: all.length },
          ...[...counts]
            .map(([value, count]) => ({ value, label: names(filterBy.source, value), count }))
            .sort((a, b) => a.label.localeCompare(b.label)),
        ]
      : undefined;
  const chosen = counts.has(parent) ? parent : 'all';
  const items = filterBy && chosen !== 'all' ? all.filter((item) => item[filterBy.field] === chosen) : all;

  const openForm = (id: string) => router.push(`/masters/${config.key}/${id}` as never);

  const handleDelete = async () => {
    if (!deleteFor) return;
    try {
      await remove.mutateAsync(deleteFor._id);
      toast.success(`${config.singular} deleted`);
      setDeleteFor(null);
    } catch (error) {
      toast.error(`Could not delete the ${config.noun}`, { description: getErrorMessage(error) });
    }
  };

  const title = config.title.toLowerCase();

  return (
    <Screen>
      <Header title={config.title} subtitle={list.data ? `${all.length} records` : config.description} />

      <ListBody<MasterRecord>
        items={items}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(item) => item._id}
        searchFields={(item) => config.search(item, names)}
        searchPlaceholder={`Search ${title}…`}
        filters={filters}
        filterValue={filters ? chosen : undefined}
        onFilterChange={setParent}
        sorts={[
          ...(config.sorts?.(names) ?? []),
          ...(config.flags
            ? [
                {
                  key: 'flags',
                  label: 'Default and pinned',
                  kind: 'number' as const,
                  value: (item: MasterRecord) => (item.is_default ? 2 : 0) + (item.is_pinned ? 1 : 0),
                },
              ]
            : []),
          { key: 'updated', label: 'Last updated', kind: 'date' as const, value: (item) => item.updatedAt },
        ]}
        emptyTitle={`No ${title} yet`}
        emptyDescription={config.description}
        emptyActionLabel={canCreate ? `Add ${config.noun}` : undefined}
        onEmptyAction={canCreate ? () => openForm('new') : undefined}
        renderItem={(item) => (
          <RecordCard
            title={config.primary(item, names)}
            subtitle={config.secondary?.(item, names)}
            icon={config.icon}
            badges={[
              ...(item.is_default ? [{ label: 'Default', tone: 'warning' as const }] : []),
              ...(item.is_pinned ? [{ label: 'Pinned', tone: 'primary' as const }] : []),
              ...(config.badges?.(item) ?? []),
            ]}
            fields={
              config.cardFields?.(item, names) ?? [
                { label: 'Created', value: formatDate(item.createdAt) },
                { label: 'Updated', value: formatDate(item.updatedAt) },
              ]
            }
            onPress={() => (canUpdate ? openForm(item._id) : setViewFor(item))}
            onMenu={() => setMenuFor(item)}
          />
        )}
      />

      {canCreate && <Fab onPress={() => openForm('new')} label={`Add ${config.noun}`} />}

      <MasterMenu
        config={config}
        item={menuFor}
        title={menuFor ? config.primary(menuFor, names) : ''}
        canUpdate={canUpdate}
        canDelete={canDelete}
        onClose={() => setMenuFor(null)}
        onView={setViewFor}
        onEdit={(item) => openForm(item._id)}
        onDelete={setDeleteFor}
      />

      <MasterDetailsSheet
        config={config}
        item={viewFor}
        names={names}
        onClose={() => setViewFor(null)}
        onEdit={
          canUpdate && viewFor
            ? () => {
                setViewFor(null);
                openForm(viewFor._id);
              }
            : undefined
        }
      />

      <ConfirmSheet
        open={deleteFor !== null}
        onClose={() => setDeleteFor(null)}
        onConfirm={handleDelete}
        loading={remove.isPending}
        title={deleteFor ? `Delete “${config.primary(deleteFor, names)}”?` : ''}
        description={`A ${config.noun} that is still in use cannot be deleted.`}
      />
    </Screen>
  );
}

function MasterMenu({
  config,
  item,
  title,
  canUpdate,
  canDelete,
  onClose,
  onView,
  onEdit,
  onDelete,
}: {
  config: MasterConfig;
  item: MasterRecord | null;
  title: string;
  canUpdate: boolean;
  canDelete: boolean;
  onClose: () => void;
  onView: (item: MasterRecord) => void;
  onEdit: (item: MasterRecord) => void;
  onDelete: (item: MasterRecord) => void;
}) {
  const router = useRouter();
  const { can } = usePermissions();
  // Masters without flags never show these two actions; the kind is then unused.
  const flags = useFlagActions(config.flags ?? 'commodity', config.noun);
  const denied = 'Your role cannot change this';
  const lot = item?.locked_in_lot as { _id?: string } | undefined;

  return (
    <ActionSheet
      open={item !== null}
      onClose={onClose}
      title={title}
      actions={[
        { label: 'View details', icon: 'eye-outline', onPress: () => item && onView(item) },
        {
          label: 'Edit',
          icon: 'create-outline',
          disabled: !canUpdate,
          disabledReason: denied,
          onPress: () => item && onEdit(item),
        },
        ...(config.flags
          ? [
              {
                label: item?.is_default ? 'Remove as default' : 'Make default',
                description: item?.is_default
                  ? `New forms start with it selected`
                  : `New forms will start with it. Only one ${config.noun} can be the default.`,
                icon: item?.is_default ? ('star' as const) : ('star-outline' as const),
                disabled: !canUpdate || flags.busy,
                disabledReason: canUpdate ? undefined : denied,
                onPress: () => item && void flags.toggleDefault(item, title),
              },
              {
                label: item?.is_pinned ? 'Unpin' : 'Pin',
                description: item?.is_pinned
                  ? 'Listed first in dropdowns'
                  : 'List it first in every dropdown. You can pin several.',
                icon: item?.is_pinned ? ('pin' as const) : ('pin-outline' as const),
                disabled: !canUpdate || flags.busy,
                disabledReason: canUpdate ? undefined : denied,
                onPress: () => item && void flags.togglePin(item, title),
              },
            ]
          : []),
        ...(lot && can('lot:read')
          ? [{ label: 'Open lots', icon: 'cog-outline' as const, onPress: () => router.push('/operations/lot') }]
          : []),
        ...(config.editOnly
          ? []
          : [
              {
                label: 'Delete',
                icon: 'trash-outline' as const,
                tone: 'danger' as const,
                disabled: !canDelete,
                disabledReason: 'Your role cannot delete this',
                onPress: () => item && onDelete(item),
              },
            ]),
      ]}
    />
  );
}
