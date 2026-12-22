import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useSaleOrder, type SaleOrder } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { SummaryStrip } from '@/components/summary-strip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { DetailRow } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { CompleteOrder } from '@/features/outward/order-actions';
import { canToggleOrder, COMPLETE_NEEDS_OUTWARD, orderStatus, orderTotals } from '@/features/outward/sale-order';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { formatCurrency, formatDate, formatDateTime, formatNumber, refLabel } from '@/lib/format';
import { useTheme } from '@/theme';

/** One sale order: who ordered it, and each grade with its price. */
export default function SaleOrderDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const goBack = useGoBack('/operations/saleorder');
  const { can } = usePermissions();
  const canUpdate = can('saleorder:update');
  const { data: order, error, refetch } = useSaleOrder(id);
  const [completing, setCompleting] = useState<SaleOrder | null>(null);

  if (!order) {
    return (
      <Screen>
        <Header title="Sale order" onBack={goBack} />
        {error ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (
          <Loading label="Loading sale order…" />
        )}
      </Screen>
    );
  }

  const totals = orderTotals(order.orders);
  const mayReserve = can('preoutward:create') && !order.is_completed;

  return (
    <Screen>
      <Header
        title={`Sale order #${order.order_no}`}
        subtitle={refLabel(order.vendor_id, 'vendor_name')}
        onBack={goBack}
        right={
          canUpdate ? (
            <Button
              icon="create-outline"
              variant="outline"
              size="sm"
              accessibilityLabel="Edit sale order"
              onPress={() => router.push(`/operations/saleorder/form?id=${order._id}`)}
            />
          ) : undefined
        }
      />
      <Body readOnly>
        <Card>
          <Badge {...orderStatus(order)} style={{ marginBottom: theme.spacing.md }} />
          <DetailRow label="Buyer" value={refLabel(order.vendor_id, 'vendor_name')} emphasis />
          <DetailRow label="Date" value={formatDate(order.date)} />
          <DetailRow label="Delivery by" value={order.delivery_by_date ? formatDate(order.delivery_by_date) : null} />
          <DetailRow label="Items" value={order.orders.length} />
          <DetailRow label="Created" value={formatDateTime(order.createdAt)} />
          <DetailRow label="Updated" value={formatDateTime(order.updatedAt)} />
        </Card>

        <SummaryStrip title="Ordered" bags={totals.bags} weight={totals.weight} amount={totals.amount} />

        <View style={{ gap: theme.spacing.md }}>
          <SectionHeader title={`Items (${order.orders.length})`} />
          {order.orders.map((line, index) => (
            <Card key={line._id ?? index}>
              <Text variant="bodyStrong">{refLabel(line.grade_id, 'grade_name')}</Text>
              <Text variant="caption" tone="muted" style={{ marginBottom: theme.spacing.sm }}>
                {refLabel(line.commodity_id, 'commodity_name')}
              </Text>
              <DetailRow label="Bags" value={formatNumber(line.bags)} />
              <DetailRow label="Weight" value={`${formatNumber(line.total_weight)} kg`} />
              <DetailRow label="Rate" value={`${formatCurrency(line.rate)}/kg`} />
              <DetailRow label="Value" value={formatCurrency(line.total_weight * line.rate)} emphasis />
            </Card>
          ))}
        </View>

        {canUpdate && !canToggleOrder(order) && (
          <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>
            {COMPLETE_NEEDS_OUTWARD}.
          </Text>
        )}
      </Body>
      {((canUpdate && canToggleOrder(order)) || mayReserve) && (
        <ActionBar>
          {canUpdate && canToggleOrder(order) && (
            <Button
              label={order.is_completed ? 'Reopen order' : 'Mark completed'}
              icon={order.is_completed ? 'refresh-outline' : 'checkmark-circle-outline'}
              variant="outline"
              style={{ flex: 1 }}
              onPress={() => setCompleting(order)}
            />
          )}
          {mayReserve && (
            <Button
              label="Reserve stock"
              icon="file-tray-full-outline"
              style={{ flex: 1 }}
              onPress={() => router.push(`/operations/preoutward/form?orderId=${order._id}`)}
            />
          )}
        </ActionBar>
      )}
      <CompleteOrder order={completing} onClose={() => setCompleting(null)} />
    </Screen>
  );
}
