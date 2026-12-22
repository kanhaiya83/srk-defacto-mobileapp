import { useEffect } from 'react';

import { defaultIdFrom, type MasterFlags } from '@/lib/master-flags';

/**
 * Starts a new record with the master's default entry selected.
 *
 * Pass the options the field actually offers: when a dependent dropdown (grades
 * of the chosen commodity) does not include the default, nothing is filled in.
 * Only an empty field is filled, so a choice the user made is never replaced,
 * and editing an existing record (`enabled` false) never touches it.
 */
export function useMasterDefault<T extends MasterFlags & { _id: string }>(
  options: readonly T[] | undefined,
  current: string | undefined | null,
  apply: (id: string) => void,
  enabled = true
): void {
  const defaultId = defaultIdFrom(options);
  useEffect(() => {
    if (enabled && !current && defaultId) apply(defaultId);
    // `apply` is a setter closure that changes every render; the inputs that matter are listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, current, defaultId]);
}
