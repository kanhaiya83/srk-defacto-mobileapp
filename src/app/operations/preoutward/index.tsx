import { useRouter } from 'expo-router';
import { useState } from 'react';

import { usePreOutwards, type PreOutward } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ActionSheet, Fab, ListBody } from '@/components/list-screen';
import { ProgressBar } from '@/components/progress-bar';
import { RecordCard } from '@/components/record-card';
import { Header, Screen } from '@/components/ui/screen';
import { preOutwardStatus, preOutwardTotals } from '@/features/outward/pre-outward';
import { DeletePreOutward, PRE_OUTWARD_LOCKED, ReleaseBags } from '@/features/outward/pre-outward-actions';
import { commodityNames } from '@/features/outward/sale-order';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useModulePermissions, usePermissions } from '@/hooks/use-permissions';
import { formatDate, formatNumber, refLabel } from '@/lib/format';

type Filter = 'all' | 'open' | 'sent';

const orderNoOf = (preOutward: PreOutward) => refLabel(preOutward.sale_order_id, 'order_no');
const groupOf = (preOutward: PreOutward) => refLabel(preOutward.company_group_id, 'group_name');

/** Stock reserved for sale orders, and how much of it has been sent. */
export default function PreOutwardListScreen() {
  const router = useRouter();
  const { can } = usePermissions();
  const { canCreate, canUpdate, canDelete } = useModulePermissions('preoutward');
  const dateFilter = useDateRangeFilter({ storageKey: 'pre-outwards', fields: entryDateFields('Pre-outward date') });
  const list = usePreOutwards(dateFilter.query);
  const [filter, setFilter] = useState<Filter>('all');
  const [menuFor, setMenuFor] = useState<PreOutward | null>(null);
  const [deleting, setDeleting] = useState<PreOutward | null>(null);
  const [releasing, setReleasing] = useState<PreOutward | null>(null);

  const all = list.data ?? [];
  const open = all.filter((item) => preOutwardTotals(item).left > 0);
  const items = filter === 'all' ? all : filter === 'open' ? open : all.filter((item) => !open.includes(item));
  const add = canCreate ? () => router.push('/operations/preoutward/form') : undefined;
  const menu = menuFor && preOutwardTotals(menuFor);

  return (
    <Screen>
      <Header title="Pre-Outward" subtitle="Stock reserved for sale orders" />
      <ListBody<PreOutward, Filter>
        items={items}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(item) => item._id}
        dateFilter={dateFilter}
        noun="pre-outwards"
        searchPlaceholder="Search pre-outward, order, commodity…"
        searchFields={(item) => [
          `#${item.preout_no}`,
          `#${orderNoOf(item)}`,
          commodityNames(item),
          groupOf(item),
          item.remarks,
          ...item.allocations.map((row) => `#${row.entry_no}`),
        ]}
        filters={[
          { value: 'all', label: 'All', count: all.length },
          { value: 'open', label: 'Bags to send', count: open.length },
          { value: 'sent', label: 'All sent', count: all.length - open.length },
        ]}
        filterValue={filter}
        onFilterChange={setFilter}
        sorts={[
          { key: 'no', label: 'Pre-outward number', kind: 'number', value: (item) => item.preout_no },
          { key: 'date', label: 'Date', kind: 'date', value: (item) => item.date },
          { key: 'order', label: 'Sale order', kind: 'number', value: (item) => Number(orderNoOf(item)) || null },
          { key: 'commodities', label: 'Commodities', value: commodityNames },
          { key: 'group', label: 'Company group', value: groupOf },
          { key: 'bags', label: 'Bags reserved', kind: 'number', value: (item) => preOutwardTotals(item).allocated },
          { key: 'left', label: 'Bags to send', kind: 'number', value: (item) => preOutwardTotals(item).left },
          { key: 'updated', label: 'Updated', kind: 'date', value: (item) => item.updatedAt },
        ]}
        summary={(visible) => {
          const totals = visible.map(preOutwardTotals);
          return {
            title: 'Reserved',
            bags: totals.reduce((sum, item) => sum + item.allocated, 0),
            weight: totals.reduce((sum, item) => sum + item.weight, 0),
            amount: totals.reduce((sum, item) => sum + item.amount, 0),
          };
        }}
        emptyTitle="No pre-outwards yet"
        emptyDescription="Reserve stock for a sale order before it is sent."
        emptyActionLabel={add && 'New pre-outward'}
        onEmptyAction={add}
        renderItem={(item) => {
          const totals = preOutwardTotals(item);
          return (
            <RecordCard
              title={`Pre-Outward #${item.preout_no}`}
              subtitle={[`Order #${orderNoOf(item)}`, formatDate(item.date), groupOf(item)].join(' · ')}
              badge={preOutwardStatus(item)}
              fields={[
                { label: 'Commodities', value: commodityNames(item) },
                { label: 'Reserved', value: `${formatNumber(totals.allocated)} bags`, emphasis: true },
                { label: 'Sent', value: `${formatNumber(totals.sent)} bags` },
              ]}
              footer={
                <ProgressBar
                  value={totals.allocated ? totals.sent / totals.allocated : 0}
                  label={`${formatNumber(totals.sent)} of ${formatNumber(totals.allocated)} bags sent`}
                />
              }
              onPress={() => router.push(`/operations/preoutward/${item._id}`)}
              onMenu={() => setMenuFor(item)}
            />
          );
        }}
      />
      {add && <Fab onPress={add} label="New pre-outward" />}

      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor ? `Pre-Outward #${menuFor.preout_no}` : undefined}
        actions={[
          {
            label: 'View details',
            icon: 'eye-outline',
            onPress: () => menuFor && router.push(`/operations/preoutward/${menuFor._id}`),
          },
          {
            label: 'Create outward',
            icon: 'cloud-upload-outline',
            disabled: !can('outward:create') || !menu || menu.left <= 0,
            disabledReason: can('outward:create') ? 'Every bag has been sent' : 'Your role cannot create outwards',
            onPress: () => menuFor && router.push(`/operations/outward/form?preOutwardId=${menuFor._id}`),
          },
          {
            label: 'Release unsent bags',
            icon: 'arrow-undo-outline',
            disabled: !canUpdate || !menu || menu.left <= 0,
            disabledReason: canUpdate ? 'Every bag has been sent' : 'Your role cannot change this',
            onPress: () => setReleasing(menuFor),
          },
          {
            label: 'Edit',
            icon: 'create-outline',
            disabled: !canUpdate,
            disabledReason: 'Your role cannot change this',
            onPress: () => menuFor && router.push(`/operations/preoutward/form?id=${menuFor._id}`),
          },
          {
            label: 'Delete',
            icon: 'trash-outline',
            tone: 'danger',
            disabled: !canDelete || !menu || menu.sent > 0,
            disabledReason: canDelete ? PRE_OUTWARD_LOCKED : 'Your role cannot delete this',
            onPress: () => setDeleting(menuFor),
          },
        ]}
      />
      <ReleaseBags preOutward={releasing} onClose={() => setReleasing(null)} />
      <DeletePreOutward preOutward={deleting} onClose={() => setDeleting(null)} />
    </Screen>
  );
}
