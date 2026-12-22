/**
 * Status of a pre-lot (or one of its allocation rows) and of a lot, with the
 * badge colour and how much is still pending.
 *
 * Pre-lot: how much of the stock put into it the lots have consumed.
 * Lot: how much of its input has come out as output or waste.
 */
export type StatusTone = "success" | "info" | "warning" | "muted" | "teal";

export interface StatusInfo {
  key: string;
  label: string;
  tone: StatusTone;
  pendingBags: number;
  pendingWeight: number;
  /** 0-100. */
  pct: number;
}

const clampPct = (n: number) => Math.max(0, Math.min(n, 100));

export function preLotStatus(allocatedBags: number, consumedBags: number, allocatedWeight = 0, consumedWeight = 0): StatusInfo {
  const pendingBags = Math.max(allocatedBags - consumedBags, 0);
  const pendingWeight = Math.max(allocatedWeight - consumedWeight, 0);
  const pct = allocatedBags > 0 ? clampPct((consumedBags / allocatedBags) * 100) : 0;
  if (allocatedBags <= 0) return { key: "empty", label: "No stock", tone: "muted", pendingBags, pendingWeight, pct };
  if (pendingBags <= 0) return { key: "consumed", label: "Fully consumed", tone: "success", pendingBags: 0, pendingWeight, pct: 100 };
  if (consumedBags > 0) return { key: "partial", label: "Partially consumed", tone: "info", pendingBags, pendingWeight, pct };
  return { key: "pending", label: "Pending", tone: "warning", pendingBags, pendingWeight, pct };
}

export interface LotLike {
  is_complete?: boolean;
  total_input_bags?: number;
  total_input_weight?: number;
  total_output_bags?: number;
  total_output_weight?: number;
  waste_bags?: number;
  outputs?: unknown[];
}

/**
 * Pending: nothing out yet. Running: some out. Processed: every input bag is
 * accounted for by output or waste, not yet marked complete. Completed: marked complete.
 */
export function lotStatus(lot: LotLike): StatusInfo {
  const inBags = Number(lot.total_input_bags) || 0;
  const outBags = (Number(lot.total_output_bags) || 0) + (Number(lot.waste_bags) || 0);
  const pendingBags = Math.max(inBags - outBags, 0);
  const pendingWeight = Math.max((Number(lot.total_input_weight) || 0) - (Number(lot.total_output_weight) || 0), 0);
  const pct = inBags > 0 ? clampPct((outBags / inBags) * 100) : 0;
  if (lot.is_complete) return { key: "completed", label: "Completed", tone: "success", pendingBags: 0, pendingWeight: 0, pct: 100 };
  if (outBags <= 0) return { key: "pending", label: "Pending", tone: "warning", pendingBags, pendingWeight, pct };
  if (pendingBags > 0) return { key: "running", label: "Running", tone: "info", pendingBags, pendingWeight, pct };
  return { key: "processed", label: "Processed", tone: "teal", pendingBags: 0, pendingWeight, pct: 100 };
}

