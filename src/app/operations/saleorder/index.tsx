import { useRouter } from 'expo-router';
import { useState } from 'react';

import { useSaleOrders, type SaleOrder } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ActionSheet, Fab, ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Header, Screen } from '@/components/ui/screen';
import { CompleteOrder, DeleteOrder } from '@/features/outward/order-actions';
import {
  canToggleOrder,
  commoditiesOf,
  COMPLETE_NEEDS_OUTWARD,
  orderStatus,
  orderTotals,
} from '@/features/outward/sale-order';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useModulePermissions } from '@/hooks/use-permissions';
import { formatCurrency, formatDate, formatNumber, refLabel } from '@/lib/format';

type Filter = 'all' | 'active' | 'completed';

/** What buyers have ordered; pre-outwards and outwards are made for these. */
export default function SaleOrderListScreen() {
  const router = useRouter();
  const { canCreate, canUpdate, canDelete } = useModulePermissions('saleorder');
  const dateFilter = useDateRangeFilter({ storageKey: 'sale-orders', fields: entryDateFields('Order date') });
  const list = useSaleOrders(dateFilter.query);
  const [filter, setFilter] = useState<Filter>('all');
  const [menuFor, setMenuFor] = useState<SaleOrder | null>(null);
  const [deleting, setDeleting] = useState<SaleOrder | null>(null);
  const [completing, setCompleting] = useState<SaleOrder | null>(null);

  const orders = list.data ?? [];
  const active = orders.filter((order) => !order.is_completed);
  const items = filter === 'all' ? orders : filter === 'active' ? active : orders.filter((order) => order.is_completed);
  const buyerOf = (order: SaleOrder) => refLabel(order.vendor_id, 'vendor_name');
  const add = canCreate ? () => router.push('/operations/saleorder/form') : undefined;

  return (
    <Screen>
      <Header title="Sale Orders" subtitle="What buyers have ordered" />
      <ListBody<SaleOrder, Filter>
        items={items}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(order) => order._id}
        dateFilter={dateFilter}
        noun="sale orders"
        searchPlaceholder="Search order, buyer, commodity…"
        searchFields={(order) => [
          `#${order.order_no}`,
          buyerOf(order),
          commoditiesOf(order),
          ...order.orders.map((line) => refLabel(line.grade_id, 'grade_name')),
        ]}
        filters={[
          { value: 'all', label: 'All', count: orders.length },
          { value: 'active', label: 'Active', count: active.length },
          { value: 'completed', label: 'Completed', count: orders.length - active.length },
        ]}
        filterValue={filter}
        onFilterChange={setFilter}
        sorts={[
          { key: 'no', label: 'Order number', kind: 'number', value: (order) => order.order_no },
          { key: 'date', label: 'Date', kind: 'date', value: (order) => order.date },
          { key: 'delivery', label: 'Delivery by', kind: 'date', value: (order) => order.delivery_by_date },
          { key: 'buyer', label: 'Buyer', value: buyerOf },
          { key: 'commodities', label: 'Commodities', value: commoditiesOf },
          { key: 'items', label: 'Items', kind: 'number', value: (order) => order.orders.length },
          { key: 'updated', label: 'Updated', kind: 'date', value: (order) => order.updatedAt },
        ]}
        summary={(visible) => {
          const { bags, weight, amount } = orderTotals(visible.flatMap((order) => order.orders));
          return { title: 'Ordered', bags, weight, amount };
        }}
        emptyTitle="No sale orders yet"
        emptyDescription="Record what a buyer ordered to start the outward flow."
        emptyActionLabel={add && 'New sale order'}
        onEmptyAction={add}
        renderItem={(order) => {
          const totals = orderTotals(order.orders);
          return (
            <RecordCard
              title={`Order #${order.order_no}`}
              subtitle={[buyerOf(order), formatDate(order.date)].join(' · ')}
              badge={orderStatus(order)}
              fields={[
                { label: 'Commodities', value: commoditiesOf(order) },
                { label: 'Items', value: order.orders.length },
                {
                  label: 'Ordered',
                  value: `${formatNumber(totals.bags)} bags, ${formatNumber(totals.weight)} kg`,
                  emphasis: true,
                },
                { label: 'Value', value: formatCurrency(totals.amount) },
                ...(order.delivery_by_date
                  ? [{ label: 'Delivery by', value: formatDate(order.delivery_by_date) }]
                  : []),
              ]}
              onPress={() => router.push(`/operations/saleorder/${order._id}`)}
              onMenu={() => setMenuFor(order)}
            />
          );
        }}
      />
      {add && <Fab onPress={add} label="New order" />}

      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor ? `Order #${menuFor.order_no}` : undefined}
        actions={[
          {
            label: 'View details',
            icon: 'eye-outline',
            onPress: () => menuFor && router.push(`/operations/saleorder/${menuFor._id}`),
          },
          {
            label: menuFor?.is_completed ? 'Reopen order' : 'Mark completed',
            icon: menuFor?.is_completed ? 'refresh-outline' : 'checkmark-circle-outline',
            disabled: !canUpdate || !menuFor || !canToggleOrder(menuFor),
            disabledReason: canUpdate ? COMPLETE_NEEDS_OUTWARD : 'Your role cannot change this',
            onPress: () => setCompleting(menuFor),
          },
          {
            label: 'Edit',
            icon: 'create-outline',
            disabled: !canUpdate,
            disabledReason: 'Your role cannot change this',
            onPress: () => menuFor && router.push(`/operations/saleorder/form?id=${menuFor._id}`),
          },
          {
            label: 'Delete',
            icon: 'trash-outline',
            tone: 'danger',
            disabled: !canDelete,
            disabledReason: 'Your role cannot delete this',
            onPress: () => setDeleting(menuFor),
          },
        ]}
      />
      <CompleteOrder order={completing} onClose={() => setCompleting(null)} />
      <DeleteOrder order={deleting} onClose={() => setDeleting(null)} />
    </Screen>
  );
}
