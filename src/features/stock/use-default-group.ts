import type { MasterLookups } from '@/features/operations/lookups';
import { useMasterDefault } from '@/hooks/use-master-default';
import { defaultIdFrom, type MasterFlags } from '@/lib/master-flags';

/** Fills an empty company group with the default one, or else the first, as the web client does. */
export function useDefaultGroup(lookups: MasterLookups, current: string, apply: (id: string) => void, enabled = true) {
  const groups: ({ _id: string } & MasterFlags)[] = lookups.raw.companyGroups;
  const offered = defaultIdFrom(groups) ? groups : groups.slice(0, 1).map(({ _id }) => ({ _id, is_default: true }));
  useMasterDefault(offered, current, apply, enabled);
}
