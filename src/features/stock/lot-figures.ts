import type { Lot, PreLot, PreLotAllocation } from '@/api/operations-api';
import type { BadgeTone } from '@/components/ui/badge';
import { formatNumber, refId } from '@/lib/format';
import type { StatusInfo, StatusTone } from '@/lib/lot-status';
import { splitConsumptionByRow, type RowConsumption } from '@/lib/prelot-rows';

const TONE: Record<StatusTone, BadgeTone> = {
  success: 'success',
  info: 'info',
  warning: 'warning',
  muted: 'neutral',
  teal: 'success',
};

/** The badge for a status, with the bags still pending where there are any. */
export const statusBadge = (status: StatusInfo, pending = false) => ({
  label:
    pending && status.pendingBags > 0 ? `${status.label} · ${formatNumber(status.pendingBags)} bags` : status.label,
  tone: TONE[status.tone],
});

export interface PreLotTotals {
  bags: number;
  weight: number;
  value: number;
  consumedBags: number;
  consumedWeight: number;
  /** Stock entries it was made from. */
  entries: number;
  perRow: Map<PreLotAllocation, RowConsumption>;
}

export function preLotTotals(preLot: PreLot): PreLotTotals {
  const rows = preLot.allocations ?? [];
  const perRow = splitConsumptionByRow(rows);
  const totals = { bags: 0, weight: 0, value: 0, consumedBags: 0, consumedWeight: 0 };
  for (const row of rows) {
    const weight = Number(row.allocated_weight) || 0;
    totals.bags += Number(row.bags_allocated) || 0;
    totals.weight += weight;
    totals.value += weight * (Number(row.inward_rate) || 0);
    totals.consumedBags += perRow.get(row)?.consumedBags ?? 0;
    totals.consumedWeight += perRow.get(row)?.consumedWeight ?? 0;
  }
  return { ...totals, entries: new Set(rows.map((row) => refId(row.stock_ledger_id))).size, perRow };
}

/** The number of a lot's pre-lot, however the server sent it. */
export const preLotNoOf = (lot: Lot): number | undefined =>
  lot.prelot_no ?? (lot.prelot_id as unknown as { prelot_no?: number } | null)?.prelot_no;
