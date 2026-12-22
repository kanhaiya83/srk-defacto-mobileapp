import type { InwardWeighBridgeEntry } from '@/api/operations-api';

/** Closed out: weighed empty, or never on a weigh bridge at all. */
export const isWeighed = (entry: Pick<InwardWeighBridgeEntry, 'empty_weight' | 'no_weighbridge'>) =>
  Boolean(entry.no_weighbridge) || entry.empty_weight > 0;

/** A GRN locks its weigh-in, except for the empty weight that is still to come. */
export const canEditWbi = (entry: InwardWeighBridgeEntry) => entry.is_mutable || !isWeighed(entry);

export const WBI_LOCKED = 'Locked: used in a GRN and the empty weight is recorded';

export const wbiStatus = (entry: InwardWeighBridgeEntry) =>
  entry.no_weighbridge
    ? { label: 'No weigh bridge', tone: 'neutral' as const }
    : isWeighed(entry)
      ? { label: 'Weighed', tone: 'success' as const }
      : { label: 'Awaiting empty weight', tone: 'warning' as const };
