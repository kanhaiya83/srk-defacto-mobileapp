import { preOutwardTotals } from './pre-outward';
import { useDeletePreOutward, useReleaseUnallocated, type PreOutward } from '@/api/operations-api';
import { ConfirmSheet } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { toastApiError } from '@/lib/api-error';
import { formatNumber } from '@/lib/format';

export const PRE_OUTWARD_LOCKED = 'Locked — bags have already been sent';

/** Asks before a pre-outward is deleted. */
export function DeletePreOutward({ preOutward, onClose }: { preOutward: PreOutward | null; onClose: () => void }) {
  const remove = useDeletePreOutward();
  const confirm = async () => {
    if (!preOutward) return;
    try {
      await remove.mutateAsync(preOutward._id);
      toast.success(`Pre-Outward #${preOutward.preout_no} deleted`);
      onClose();
    } catch (error) {
      toastApiError(error, 'Could not delete the pre-outward');
    }
  };
  return (
    <ConfirmSheet
      open={preOutward !== null}
      onClose={onClose}
      onConfirm={() => void confirm()}
      loading={remove.isPending}
      title={preOutward ? `Delete Pre-Outward #${preOutward.preout_no}?` : ''}
      description="All the stock reserved here goes back to the inventory."
    />
  );
}

/** Asks before the bags that were not sent go back to the inventory. */
export function ReleaseBags({ preOutward, onClose }: { preOutward: PreOutward | null; onClose: () => void }) {
  const release = useReleaseUnallocated();
  const left = preOutward ? preOutwardTotals(preOutward).left : 0;
  const confirm = async () => {
    if (!preOutward) return;
    try {
      await release.mutateAsync(preOutward._id);
      toast.success('Unsent bags released', { description: `${formatNumber(left)} bags are back in stock.` });
      onClose();
    } catch (error) {
      toastApiError(error, 'Could not release the bags');
    }
  };
  return (
    <ConfirmSheet
      open={preOutward !== null}
      onClose={onClose}
      onConfirm={() => void confirm()}
      loading={release.isPending}
      tone="primary"
      icon="arrow-undo-outline"
      title="Release unsent bags?"
      description={`Pre-Outward #${preOutward?.preout_no} has ${formatNumber(left)} bags that were not sent. They go back to the inventory. This cannot be undone.`}
      confirmLabel="Release bags"
    />
  );
}
