import {
  AGE_BUCKETS,
  getAgeBucketKey,
  getEntryAgeDays,
  getStockBreakdown,
  netStock,
  ownerId,
  ownerLabel,
  resolveId,
  resolveName,
  type LookupMaps,
} from './helpers';
import type { StockLedgerEntry } from '@/api/operations-api';

export interface StockGroup {
  key: string;
  label: string;
  entries: number;
  /** Net of transfers. */
  totalBags: number;
  totalWeight: number;
  totalValue: number;
  availableBags: number;
  availableWeight: number;
  availableValue: number;
  /** Held for a pre-lot or a pre-outward. */
  allocatedBags: number;
  consumedBags: number;
  dispatchedBags: number;
}

export type GroupBy = 'commodity' | 'company' | 'grade' | 'location' | 'ageing';

const UNDATED = 'unknown';

export function groupStock(entries: StockLedgerEntry[], by: GroupBy, maps: LookupMaps): StockGroup[] {
  const identify = {
    commodity: (e: StockLedgerEntry) => [
      resolveId(e.commodity_id),
      resolveName(e.commodity_id, maps.commodity, 'commodity_name'),
    ],
    company: (e: StockLedgerEntry) => [ownerId(e), ownerLabel(e, maps)],
    grade: (e: StockLedgerEntry) => [resolveId(e.grade_id), resolveName(e.grade_id, maps.grade, 'grade_name')],
    location: (e: StockLedgerEntry) => [
      resolveId(e.location_id),
      resolveName(e.location_id, maps.location, 'location_name'),
    ],
    ageing: (e: StockLedgerEntry) => {
      const key = getAgeBucketKey(getEntryAgeDays(e)) ?? UNDATED;
      return [key, AGE_BUCKETS.find((bucket) => bucket.key === key)?.label ?? 'Undated'];
    },
  }[by];

  const groups = new Map<string, StockGroup>();
  for (const entry of entries) {
    const [key, label] = identify(entry);
    const group: StockGroup = groups.get(key) ?? {
      key,
      label,
      entries: 0,
      totalBags: 0,
      totalWeight: 0,
      totalValue: 0,
      availableBags: 0,
      availableWeight: 0,
      availableValue: 0,
      allocatedBags: 0,
      consumedBags: 0,
      dispatchedBags: 0,
    };
    const parts = getStockBreakdown(entry);
    const net = netStock(entry);
    group.entries += 1;
    group.totalBags += net.bags;
    group.totalWeight += net.weight;
    group.totalValue += net.value;
    group.availableBags += parts.available_bags;
    group.availableWeight += parts.available_weight;
    group.availableValue += parts.available_weight * (entry.rate_per_kg || 0);
    group.allocatedBags += parts.prelot_bags + parts.preoutward_bags;
    group.consumedBags += parts.consumed_bags;
    group.dispatchedBags += parts.dispatched_bags;
    groups.set(key, group);
  }
  // Ages go from new to old; everything else by size.
  const order = [...AGE_BUCKETS.map((bucket) => bucket.key as string), UNDATED];
  return [...groups.values()].sort((a, b) =>
    by === 'ageing' ? order.indexOf(a.key) - order.indexOf(b.key) : b.totalBags - a.totalBags
  );
}

/** The parts every stock chart shows, in the order that fixes their colours. */
export const groupParts = (group: StockGroup) => [
  { label: 'Available', value: group.availableBags, series: 0 },
  { label: 'Allocated', value: group.allocatedBags, series: 1 },
  { label: 'Consumed', value: group.consumedBags, series: 2 },
  { label: 'Dispatched', value: group.dispatchedBags, series: 3 },
];
