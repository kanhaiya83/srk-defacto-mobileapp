import { useDeleteOutward, type OutwardEntry } from '@/api/operations-api';
import { ConfirmSheet } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { toastApiError } from '@/lib/api-error';

/** Asks before an outward is deleted. */
export function DeleteOutward({ outward, onClose }: { outward: OutwardEntry | null; onClose: () => void }) {
  const remove = useDeleteOutward();
  const confirm = async () => {
    if (!outward) return;
    try {
      await remove.mutateAsync(outward._id);
      toast.success(`Outward #${outward.outward_no} deleted`);
      onClose();
    } catch (error) {
      toastApiError(error, 'Could not delete the outward');
    }
  };
  return (
    <ConfirmSheet
      open={outward !== null}
      onClose={onClose}
      onConfirm={() => void confirm()}
      loading={remove.isPending}
      title={outward ? `Delete Outward #${outward.outward_no}?` : ''}
      description="Its stock goes back to the pre-outward it came from. Its photos and notes are deleted. An outward with bills cannot be deleted."
    />
  );
}
