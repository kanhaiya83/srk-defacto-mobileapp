import type { BillAssignment, BillEntry, GenerateGrnEntry, InwardEntry } from '@/api/operations-api';
import { isGrnFullyInwarded } from '@/lib/inward-coverage';

type Adjusted = Pick<BillEntry, 'total_bags' | 'bill_weight' | 'adjustment_bags' | 'adjustment_weight'>;
type Assigned = Pick<BillAssignment, 'bill_entry_id' | 'grn_entry_item_id' | 'assigned_bags' | 'assigned_weight'>;

const n = (value: unknown) => Number(value) || 0;
const sum = <T>(items: T[], pick: (item: T) => unknown) => items.reduce((total, item) => total + n(pick(item)), 0);

/** Same weight tolerance the server enforces on save. */
export const WEIGHT_TOLERANCE = 0.01;

/**
 * What a bill's assignments must add up to: its printed figures plus any
 * adjustment, which is what the server checks and puts into stock.
 */
export const billTarget = (bill: Adjusted) => ({
  bags: n(bill.total_bags) + n(bill.adjustment_bags),
  weight: n(bill.bill_weight) + n(bill.adjustment_weight),
});

const assignedTo = (rows: { assigned_bags: number | ''; assigned_weight: number | '' }[]) => ({
  bags: sum(rows, (row) => row.assigned_bags),
  weight: sum(rows, (row) => row.assigned_weight),
});

const reaches = (target: { bags: number; weight: number }, given: { bags: number; weight: number }) => ({
  bags: Math.round(given.bags) === Math.round(target.bags),
  weight: Math.abs(given.weight - target.weight) <= WEIGHT_TOLERANCE,
});

const assignmentsOf = <T extends Assigned>(bill: { _id: string }, assignments: T[]) =>
  assignments.filter((row) => row.bill_entry_id === bill._id);

export type BillState = 'assigned' | 'partial' | 'unassigned';

export function billState(bill: Adjusted & { _id: string }, assignments: Assigned[]): BillState {
  const own = assignmentsOf(bill, assignments);
  const given = assignedTo(own);
  const met = reaches(billTarget(bill), given);
  if (met.bags && met.weight) return 'assigned';
  return given.bags > 0 ? 'partial' : 'unassigned';
}

export type GrnStage = 'billing' | 'assigning' | 'ready' | 'done';

export interface GrnBilling {
  bills: BillEntry[];
  bags: number;
  weight: number;
  amount: number;
  /** Bags no bill covers yet. */
  pending: number;
  /** 0 to 1. */
  progress: number;
  stage: GrnStage;
}

/** How far a GRN has come from received goods to booked stock. */
export function grnBilling(
  grn: GenerateGrnEntry,
  allBills: BillEntry[],
  assignments: BillAssignment[],
  inwards: InwardEntry[]
): GrnBilling {
  const bills = allBills.filter((bill) => bill.grn_id === grn._id);
  const own = assignments.filter((row) => row.grn_id === grn._id);
  const bags = sum(bills, (bill) => bill.total_bags);
  const total = n(grn.total_bags);
  const billed = total > 0 && bags >= total;
  return {
    bills,
    bags,
    weight: sum(bills, (bill) => bill.bill_weight),
    amount: sum(bills, (bill) => bill.amount),
    pending: Math.max(0, total - bags),
    progress: total > 0 ? Math.min(1, bags / total) : 0,
    stage: isGrnFullyInwarded(grn, assignments, inwards)
      ? 'done'
      : !billed
        ? 'billing'
        : bills.every((bill) => billState(bill, own) === 'assigned')
          ? 'ready'
          : 'assigning',
  };
}

export const GRN_STAGE = {
  billing: { label: 'Billing pending', tone: 'warning' },
  assigning: { label: 'Assignment pending', tone: 'warning' },
  ready: { label: 'Ready for inward', tone: 'info' },
  done: { label: 'Inward created', tone: 'success' },
} as const;

/** Why the "Create inward" button is not on offer yet. */
export const inwardBlockedBy = ({ stage, pending }: Pick<GrnBilling, 'stage' | 'pending'>) =>
  stage === 'billing'
    ? `${pending} bags still have no bill`
    : stage === 'assigning'
      ? 'Assign every bill to the GRN entries first'
      : undefined;

/**
 * Once any stock exists for a GRN its bills' quantities, amounts and
 * assignments are locked; the server refuses changes too.
 */
export const isBillingLocked = (grn: GenerateGrnEntry, inwards: Pick<InwardEntry, 'grn_entry_item_id'>[]) =>
  Boolean(grn.inward_created) ||
  (grn.entries ?? []).some((line) => inwards.some((inward) => inward.grn_entry_item_id === line._id));

/** Bags of a grade that arrived and are on no other bill. */
export function bagsLeftToBill(
  grn: Pick<GenerateGrnEntry, 'entries'>,
  bills: Pick<BillEntry, '_id' | 'grade_id' | 'total_bags'>[],
  gradeId: string,
  billId?: string
) {
  const received = sum(
    (grn.entries ?? []).filter((line) => line.grade_id === gradeId),
    (line) => line.bags_used
  );
  const billed = sum(
    bills.filter((bill) => bill._id !== billId && bill.grade_id === gradeId),
    (bill) => bill.total_bags
  );
  return { billed, left: received - billed };
}

// ── Sharing one bill out over the GRN's entries ─────────────────────────────

export interface AssignRow {
  grn_entry_item_id: string;
  assigned_bags: number | '';
  assigned_weight: number | '';
}

type Line = { _id: string; grade_id: string; bags_used: number };

/** Entries a bill can be assigned to: those of its grade. */
export const linesForBill = <T extends Line>(bill: Pick<BillEntry, 'grade_id'>, lines: T[]) =>
  lines.filter((line) => line.grade_id === bill.grade_id);

/**
 * The rows a bill opens with: what was saved, or the whole bill on the only
 * entry it can go to.
 */
export function startingRows(bill: BillEntry, lines: Line[], assignments: Assigned[]): AssignRow[] {
  const matching = linesForBill(bill, lines);
  const own = assignmentsOf(bill, assignments);
  const target = billTarget(bill);
  return matching.map(({ _id }) => {
    const saved = own.find((row) => row.grn_entry_item_id === _id);
    if (saved) {
      return { grn_entry_item_id: _id, assigned_bags: saved.assigned_bags, assigned_weight: saved.assigned_weight };
    }
    if (own.length === 0 && matching.length === 1) return fullRow(_id, target);
    return { grn_entry_item_id: _id, assigned_bags: '', assigned_weight: '' };
  });
}

const fullRow = (lineId: string, target: { bags: number; weight: number }): AssignRow => ({
  grn_entry_item_id: lineId,
  assigned_bags: target.bags,
  assigned_weight: target.weight,
});

const round2 = (value: number) => Number(value.toFixed(2));

/**
 * Sets one row's bags and works out its weight: a fair share of the weight not
 * yet given out, and all that is left of it for the last bags.
 */
export function withBags(rows: AssignRow[], lineId: string, bags: number | '', bill: Adjusted): AssignRow[] {
  const target = billTarget(bill);
  const others = assignedTo(rows.filter((row) => row.grn_entry_item_id !== lineId));
  const bagsLeft = Math.max(0, target.bags - others.bags);
  const weightLeft = Math.max(0, target.weight - others.weight);
  const weight =
    bags === ''
      ? ''
      : bags === 0 || bagsLeft === 0
        ? 0
        : round2(bags >= bagsLeft ? weightLeft : (bags * weightLeft) / bagsLeft);
  return rows.map((row) =>
    row.grn_entry_item_id === lineId ? { ...row, assigned_bags: bags, assigned_weight: weight } : row
  );
}

export const withWeight = (rows: AssignRow[], lineId: string, weight: number | ''): AssignRow[] =>
  rows.map((row) => (row.grn_entry_item_id === lineId ? { ...row, assigned_weight: weight } : row));

/** The whole bill on one entry, nothing on the others. */
export const withAllOn = (rows: AssignRow[], lineId: string, bill: Adjusted): AssignRow[] =>
  rows.map((row) =>
    row.grn_entry_item_id === lineId
      ? fullRow(lineId, billTarget(bill))
      : { ...row, assigned_bags: 0, assigned_weight: 0 }
  );

/** Bags of an entry that no other bill has taken. */
export const bagsFree = (line: Pick<Line, '_id' | 'bags_used'>, billId: string, assignments: Assigned[]) =>
  Math.max(
    0,
    n(line.bags_used) -
      sum(
        assignments.filter((row) => row.grn_entry_item_id === line._id && row.bill_entry_id !== billId),
        (row) => row.assigned_bags
      )
  );

export interface AssignCheck {
  bags: number;
  weight: number;
  target: { bags: number; weight: number };
  bagsMatch: boolean;
  weightMatch: boolean;
  /** What is wrong, by entry. */
  problems: Record<string, string>;
  valid: boolean;
}

export function checkRows(bill: BillEntry, rows: AssignRow[], lines: Line[], assignments: Assigned[]): AssignCheck {
  const target = billTarget(bill);
  const given = assignedTo(rows);
  const met = reaches(target, given);
  const problems: Record<string, string> = {};
  for (const row of rows) {
    const line = lines.find((item) => item._id === row.grn_entry_item_id);
    const bags = n(row.assigned_bags);
    if (!line || bags <= 0) continue;
    const free = bagsFree(line, bill._id, assignments);
    const left = Math.max(0, target.bags - (given.bags - bags));
    if (bags > free) problems[line._id] = `Only ${free} bags of this entry are free`;
    else if (bags > left) problems[line._id] = `Only ${left} bags of this bill are left`;
  }
  return {
    ...given,
    target,
    bagsMatch: met.bags,
    weightMatch: met.weight,
    problems,
    valid: met.bags && met.weight && Object.keys(problems).length === 0,
  };
}

/** The bill's own part of what is sent, leaving out entries that got nothing. */
export const rowsToSave = (billId: string, rows: AssignRow[]) =>
  rows
    .filter((row) => n(row.assigned_bags) > 0)
    .map((row) => ({
      bill_entry_id: billId,
      grn_entry_item_id: row.grn_entry_item_id,
      assigned_bags: n(row.assigned_bags),
      assigned_weight: n(row.assigned_weight),
    }));

/** Every assignment of the GRN with one bill's replaced: the server saves them as a set. */
export const replaceAssignments = (assignments: Assigned[], billId: string, rows: AssignRow[]) => [
  ...assignments
    .filter((row) => row.bill_entry_id !== billId)
    .map(({ bill_entry_id, grn_entry_item_id, assigned_bags, assigned_weight }) => ({
      bill_entry_id,
      grn_entry_item_id,
      assigned_bags,
      assigned_weight,
    })),
  ...rowsToSave(billId, rows),
];

const signature = (rows: Omit<Assigned, 'bill_entry_id'>[]) =>
  rows
    .map((row) => `${row.grn_entry_item_id}:${row.assigned_bags}:${row.assigned_weight}`)
    .sort()
    .join();

/** Whether what is on screen differs from what is saved, prefilled rows included. */
export const isUnsaved = (billId: string, rows: AssignRow[], assignments: Assigned[]) =>
  signature(rowsToSave(billId, rows)) !==
  signature(assignments.filter((row) => row.bill_entry_id === billId && row.assigned_bags > 0));
