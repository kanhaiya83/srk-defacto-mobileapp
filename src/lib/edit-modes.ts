/**
 * Helpers for the mode-split edit screens (Pre-Lot: add / remove / details,
 * Lot Input: add to pre-lot / consume / remove / details). Each mode may change
 * only its own aspect, so these work out what a row may be reduced to and what
 * the pending change adds up to, for the save bar.
 */

export interface QtyRow {
  /** Saved row id; absent on a row added since the last save. */
  id?: string;
  ledger: string;
  bags: number;
  weight: number;
}

export interface Qty {
  bags: number;
  weight: number;
}

/**
 * The least each row may be reduced to in Remove mode. Lots consume a pre-lot
 * by stock entry, so an entry's rows together must keep at least what lots have
 * already used: a row may go as low as that use minus what the entry's other
 * kept rows still hold. Rows marked removed hold nothing.
 */
export function rowFloors<T extends QtyRow>(
  rows: T[],
  consumedByLedger: Map<string, Qty>,
  isRemoved: (row: T) => boolean = () => false,
): Map<T, Qty> {
  const kept = new Map<string, Qty>();
  for (const r of rows) {
    if (isRemoved(r)) continue;
    const k = kept.get(r.ledger) ?? { bags: 0, weight: 0 };
    kept.set(r.ledger, { bags: k.bags + r.bags, weight: k.weight + r.weight });
  }
  const out = new Map<T, Qty>();
  for (const r of rows) {
    const used = consumedByLedger.get(r.ledger) ?? { bags: 0, weight: 0 };
    const total = kept.get(r.ledger) ?? { bags: 0, weight: 0 };
    const self = isRemoved(r) ? { bags: 0, weight: 0 } : r;
    out.set(r, {
      bags: Math.max(used.bags - (total.bags - self.bags), 0),
      weight: Math.max(used.weight - (total.weight - self.weight), 0),
    });
  }
  return out;
}

/** Keeps a reduced value between the floor and the saved value. */
export function clampReduced(value: number, floor: number, saved: number): number {
  const v = Number.isFinite(value) ? value : 0;
  return Math.min(Math.max(v, floor), saved);
}

export interface ChangeSummary {
  addedRows: number;
  addedBags: number;
  addedWeight: number;
  /** Saved rows taken out entirely. */
  deletedRows: number;
  /** Saved rows kept with fewer bags or less weight. */
  reducedRows: number;
  /** Bags and weight leaving, from deleted and reduced rows together. */
  removedBags: number;
  removedWeight: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** What the current rows add and take away compared with the saved ones. */
export function summarizeChanges(saved: QtyRow[], current: QtyRow[]): ChangeSummary {
  const s: ChangeSummary = { addedRows: 0, addedBags: 0, addedWeight: 0, deletedRows: 0, reducedRows: 0, removedBags: 0, removedWeight: 0 };
  const byId = new Map(current.filter((r) => r.id).map((r) => [r.id as string, r]));
  for (const r of current) {
    if (r.id && saved.some((x) => x.id === r.id)) continue;
    s.addedRows += 1;
    s.addedBags += r.bags;
    s.addedWeight += r.weight;
  }
  for (const b of saved) {
    const now = b.id ? byId.get(b.id) : undefined;
    if (!now || now.bags <= 0) {
      s.deletedRows += 1;
      s.removedBags += b.bags;
      s.removedWeight += b.weight;
      continue;
    }
    const lessBags = Math.max(b.bags - now.bags, 0);
    const lessWeight = Math.max(b.weight - now.weight, 0);
    if (lessBags > 0 || lessWeight > 0.005) s.reducedRows += 1;
    s.removedBags += lessBags;
    s.removedWeight += lessWeight;
  }
  s.addedWeight = r2(s.addedWeight);
  s.removedWeight = r2(s.removedWeight);
  return s;
}

/** True when two row lists hold the same rows with the same values, in order. */
export function sameRows<T extends object>(a: T[], b: T[], fields: (keyof T)[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((row, i) => fields.every((f) => {
    const x = row[f];
    const y = b[i][f];
    if (typeof x === "number" && typeof y === "number") return Math.abs(x - y) < 0.005;
    return (x ?? "") === (y ?? "");
  }));
}
