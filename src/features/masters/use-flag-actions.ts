import { useMasterFlags, type MasterFlagKind } from '@/api/masters-api';
import { getErrorMessage } from '@/api/request';
import { toast } from '@/components/ui/toast';
import type { MasterFlags } from '@/lib/master-flags';

/** Makes an entry its master's default, or pins it, and says what that does. */
export function useFlagActions(kind: MasterFlagKind, noun: string) {
  const { setDefault, setPinned } = useMasterFlags(kind);

  const toggleDefault = async (item: MasterFlags & { _id: string }, label: string) => {
    const value = !item.is_default;
    try {
      await setDefault.mutateAsync({ id: item._id, value });
      toast.success(value ? `“${label}” is now the default ${noun}` : `“${label}” is no longer the default ${noun}`, {
        description: value ? 'New forms will start with it selected.' : undefined,
      });
    } catch (error) {
      toast.error('Could not change the default', { description: getErrorMessage(error) });
    }
  };

  const togglePin = async (item: MasterFlags & { _id: string }, label: string) => {
    const value = !item.is_pinned;
    try {
      await setPinned.mutateAsync({ id: item._id, value });
      toast.success(value ? `“${label}” is pinned` : `“${label}” is unpinned`, {
        description: value ? `It will be listed first in every ${noun} dropdown.` : undefined,
      });
    } catch (error) {
      toast.error('Could not change the pin', { description: getErrorMessage(error) });
    }
  };

  return { toggleDefault, togglePin, busy: setDefault.isPending || setPinned.isPending };
}
