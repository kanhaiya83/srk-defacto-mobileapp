import { useDeleteSaleOrder, useUpdateSaleOrder, type SaleOrder } from '@/api/operations-api';
import { ConfirmSheet } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { toastApiError } from '@/lib/api-error';

/** Asks before an order is deleted. */
export function DeleteOrder({
  order,
  onClose,
  onDeleted,
}: {
  order: SaleOrder | null;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const remove = useDeleteSaleOrder();
  const confirm = async () => {
    if (!order) return;
    try {
      await remove.mutateAsync(order._id);
      toast.success(`Sale order #${order.order_no} deleted`);
      onClose();
      onDeleted?.();
    } catch (error) {
      toastApiError(error, 'Could not delete the sale order');
    }
  };
  return (
    <ConfirmSheet
      open={order !== null}
      onClose={onClose}
      onConfirm={() => void confirm()}
      loading={remove.isPending}
      title={order ? `Delete order #${order.order_no}?` : ''}
      description="This cannot be undone. An order that a pre-outward was made for cannot be deleted."
    />
  );
}

/** Asks before an order is closed, or opened again. */
export function CompleteOrder({ order, onClose }: { order: SaleOrder | null; onClose: () => void }) {
  const update = useUpdateSaleOrder();
  const reopening = order?.is_completed ?? false;
  const confirm = async () => {
    if (!order) return;
    try {
      await update.mutateAsync({ id: order._id, data: { is_completed: !order.is_completed } });
      toast.success(`Sale order #${order.order_no} ${order.is_completed ? 'reopened' : 'completed'}`);
      onClose();
    } catch (error) {
      toastApiError(error, 'Could not change the sale order');
    }
  };
  return (
    <ConfirmSheet
      open={order !== null}
      onClose={onClose}
      onConfirm={() => void confirm()}
      loading={update.isPending}
      tone="primary"
      icon={reopening ? 'refresh-outline' : 'checkmark-circle-outline'}
      title={order ? `${reopening ? 'Reopen' : 'Complete'} order #${order.order_no}?` : ''}
      description={
        reopening
          ? 'It can be chosen for new pre-outwards and outwards again.'
          : 'It will no longer be offered for new pre-outwards and outwards. You can reopen it later.'
      }
      confirmLabel={reopening ? 'Reopen' : 'Mark completed'}
    />
  );
}
