import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';

import { useOutwards, useOutwardWeighBridgeEntries, useSaleOrders, type OutwardEntry } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ActionSheet, Fab, ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Header, Screen } from '@/components/ui/screen';
import { useListMemos } from '@/features/memos/scope-memos';
import { useMasterLookups } from '@/features/operations/lookups';
import { DeleteOutward } from '@/features/outward/delete-outward';
import { companiesOf, outwardAmount, OUTWARD_LOCKED, trucksByOutward } from '@/features/outward/outward';
import { commodityNames } from '@/features/outward/sale-order';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useModulePermissions, usePermissions } from '@/hooks/use-permissions';
import { EM_DASH, formatDate, formatNumber, refId, refLabel } from '@/lib/format';

type Filter = 'all' | 'pending' | 'linked';

const buyerOf = (outward: OutwardEntry) => refLabel(outward.vendor_id, 'vendor_name');
const preOutwardOf = (outward: OutwardEntry) => outward.dispatches[0]?.preoutward_id;

/** Stock that has been sent to buyers. */
export default function OutwardListScreen() {
  const router = useRouter();
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const { canCreate, canUpdate, canDelete } = useModulePermissions('outward');
  const dateFilter = useDateRangeFilter({ storageKey: 'outwards', fields: entryDateFields('Outward date') });
  const list = useOutwards(dateFilter.query);
  const seesTrucks = can('wbo:read');
  const trucks = trucksByOutward(useOutwardWeighBridgeEntries(undefined, seesTrucks).data);
  const { data: orders } = useSaleOrders(undefined, can('saleorder:read'));
  const orderNos = useMemo(() => new Map(orders?.map((order) => [order._id, order.order_no])), [orders]);

  const [filter, setFilter] = useState<Filter>('all');
  const [menuFor, setMenuFor] = useState<OutwardEntry | null>(null);
  const [deleting, setDeleting] = useState<OutwardEntry | null>(null);

  const all = list.data ?? [];
  const { memosOf, memoSheet } = useListMemos(
    'OUTWARD',
    all.map((outward) => outward._id)
  );
  const linked = all.filter((outward) => trucks.has(outward._id));
  const items = filter === 'all' ? all : all.filter((outward) => trucks.has(outward._id) === (filter === 'linked'));

  const orderNoOf = (outward: OutwardEntry) => orderNos.get(refId(preOutwardOf(outward)?.sale_order_id)) ?? null;
  const add = canCreate ? () => router.push('/operations/outward/form') : undefined;
  const locked = Boolean(menuFor && trucks.has(menuFor._id));

  return (
    <Screen>
      <Header title="Outward" subtitle="Stock sent to buyers" />
      <ListBody<OutwardEntry, Filter>
        items={items}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(outward) => outward._id}
        dateFilter={dateFilter}
        noun="outwards"
        searchPlaceholder="Search outward, buyer, vehicle…"
        searchFields={(outward) => [
          `#${outward.outward_no}`,
          buyerOf(outward),
          commodityNames(outward),
          companiesOf(outward, lookups),
          trucks.get(outward._id)?.vehicle_no,
          outward.remarks,
          ...outward.dispatches.map((row) => `#${row.entry_no}`),
        ]}
        filters={
          seesTrucks
            ? [
                { value: 'all', label: 'All', count: all.length },
                { value: 'pending', label: 'Not weighed', count: all.length - linked.length },
                { value: 'linked', label: 'Weighed out', count: linked.length },
              ]
            : undefined
        }
        filterValue={seesTrucks ? filter : undefined}
        onFilterChange={setFilter}
        sorts={[
          { key: 'no', label: 'Outward number', kind: 'number', value: (outward) => outward.outward_no },
          { key: 'date', label: 'Date', kind: 'date', value: (outward) => outward.date },
          {
            key: 'preout',
            label: 'Pre-outward',
            kind: 'number',
            value: (outward) => preOutwardOf(outward)?.preout_no ?? null,
          },
          { key: 'order', label: 'Sale order', kind: 'number', value: orderNoOf },
          { key: 'buyer', label: 'Buyer', value: buyerOf },
          { key: 'commodities', label: 'Commodities', value: commodityNames },
          { key: 'companies', label: 'Companies', value: (outward) => companiesOf(outward, lookups) },
          { key: 'bags', label: 'Bags', kind: 'number', value: (outward) => outward.total_bags },
          { key: 'weight', label: 'Weight', kind: 'number', value: (outward) => outward.total_weight },
          { key: 'updated', label: 'Updated', kind: 'date', value: (outward) => outward.updatedAt },
        ]}
        summary={(visible) => ({
          title: 'Sent',
          bags: visible.reduce((sum, outward) => sum + (outward.total_bags ?? 0), 0),
          weight: visible.reduce((sum, outward) => sum + (outward.total_weight ?? 0), 0),
          amount: visible.reduce((sum, outward) => sum + outwardAmount(outward), 0),
        })}
        emptyTitle="No outwards yet"
        emptyDescription="Send the stock of a pre-outward to its buyer."
        emptyActionLabel={add && 'New outward'}
        onEmptyAction={add}
        renderItem={(outward) => {
          const truck = trucks.get(outward._id);
          const orderNo = orderNoOf(outward);
          return (
            <RecordCard
              title={`Outward #${outward.outward_no}`}
              subtitle={[buyerOf(outward), formatDate(outward.date)].join(' · ')}
              badge={
                seesTrucks
                  ? truck
                    ? { label: `WBO ${truck.wbo_id}`, tone: 'success' }
                    : { label: 'Not weighed', tone: 'warning' }
                  : undefined
              }
              fields={[
                { label: 'Commodities', value: commodityNames(outward) },
                { label: 'Companies', value: companiesOf(outward, lookups) },
                {
                  label: 'Sent',
                  value: `${formatNumber(outward.total_bags)} bags, ${formatNumber(outward.total_weight)} kg`,
                  emphasis: true,
                },
                {
                  label: 'Pre-outward',
                  value: [`#${preOutwardOf(outward)?.preout_no ?? EM_DASH}`, orderNo && `Order #${orderNo}`]
                    .filter(Boolean)
                    .join(' · '),
                },
                ...(truck?.vehicle_no ? [{ label: 'Vehicle', value: truck.vehicle_no }] : []),
              ]}
              onPress={() => router.push(`/operations/outward/${outward._id}`)}
              onMenu={() => setMenuFor(outward)}
              memos={memosOf(outward._id, `Outward #${outward.outward_no}`)}
            />
          );
        }}
      />
      {add && <Fab onPress={add} label="New outward" />}

      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor ? `Outward #${menuFor.outward_no}` : undefined}
        actions={[
          {
            label: 'View details and bills',
            icon: 'eye-outline',
            onPress: () => menuFor && router.push(`/operations/outward/${menuFor._id}`),
          },
          {
            label: 'Challan report',
            icon: 'receipt-outline',
            disabled: !can('outward-challan-report:read'),
            disabledReason: 'Your role cannot see this report',
            onPress: () => menuFor && router.push(`/operations/outward-challan-report/${menuFor._id}`),
          },
          {
            label: 'Edit',
            icon: 'create-outline',
            disabled: !canUpdate || locked,
            disabledReason: canUpdate ? OUTWARD_LOCKED : 'Your role cannot change this',
            onPress: () => menuFor && router.push(`/operations/outward/form?id=${menuFor._id}`),
          },
          {
            label: 'Delete',
            icon: 'trash-outline',
            tone: 'danger',
            disabled: !canDelete || locked,
            disabledReason: canDelete ? OUTWARD_LOCKED : 'Your role cannot delete this',
            onPress: () => setDeleting(menuFor),
          },
        ]}
      />
      <DeleteOutward outward={deleting} onClose={() => setDeleting(null)} />
      {memoSheet}
    </Screen>
  );
}
