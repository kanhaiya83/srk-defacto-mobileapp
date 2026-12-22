import { entryTitle, stockNo, totalsOf } from './initial-stock';
import { useDeleteInitialStock, type InitialStockEntry } from '@/api/operations-api';
import { Button } from '@/components/ui/button';
import { ConfirmSheet, Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { toastApiError } from '@/lib/api-error';
import { formatNumber } from '@/lib/format';

/** Asks before deleting an entry, or says why it has to stay. */
export function DeleteInitialStock({
  entry,
  onClose,
  onDeleted,
}: {
  entry: InitialStockEntry | null;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const remove = useDeleteInitialStock();
  const used = entry ? totalsOf(entry).used : 0;

  const confirm = async () => {
    if (!entry) return;
    try {
      await remove.mutateAsync(entry._id);
      toast.success(`${stockNo(entry)} deleted`);
      onClose();
      onDeleted?.();
    } catch (error) {
      toastApiError(error, 'Could not delete the initial stock');
    }
  };

  if (entry && used > 0) {
    return (
      <Sheet
        open
        onClose={onClose}
        title={`${stockNo(entry)} cannot be deleted`}
        footer={<Button label="OK" style={{ flex: 1 }} onPress={onClose} />}
      >
        <SheetBody>
          <Text>{`${formatNumber(used)} of its bags are already used. Take them out of the pre-lots, transfers or outwards first.`}</Text>
        </SheetBody>
      </Sheet>
    );
  }
  return (
    <ConfirmSheet
      open={entry !== null}
      onClose={onClose}
      onConfirm={() => void confirm()}
      loading={remove.isPending}
      title={entry ? `Delete ${entryTitle(entry)}?` : ''}
      description="This removes all its grades from the inventory, reverses the bag stock and deletes its photos, videos and notes."
      confirmLabel="Delete"
    />
  );
}
