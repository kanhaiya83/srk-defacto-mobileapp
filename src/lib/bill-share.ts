/* eslint-disable @typescript-eslint/no-explicit-any */
const n = (v: unknown) => Number(v) || 0;

const MONEY_FIELDS = [
  "amount",
  "amount_before_gst",
  "amount_after_gst",
  "cgst",
  "sgst",
  "igst",
  "discount",
  "net_amount",
] as const;

/**
 * How much of a bill one assignment took, as a fraction.
 *
 * Assigned figures are out of the bill's adjusted totals (bill plus or minus
 * its adjustment), so they must be divided by those — dividing by the printed
 * bill weight made a fully assigned bill look 90% or 110% assigned.
 */
export const assignedRatio = (bill: any, assignment: any): number => {
  const billWeight = n(bill.bill_weight) + n(bill.adjustment_weight);
  if (billWeight > 0) return n(assignment.assigned_weight ?? billWeight) / billWeight;
  const billBags = n(bill.total_bags) + n(bill.adjustment_bags);
  if (billBags > 0) return n(assignment.assigned_bags ?? billBags) / billBags;
  return 1;
};

/**
 * An inward's bills, each cut down to the part that inward received. A bill
 * can be split over several inwards; showing it whole on each counts it twice.
 * `_fullBill` keeps the original for the bill details dialog.
 */
export const billsOfInward = (inward: any): any[] => {
  const byBill = new Map<string, any>();
  for (const a of inward?.bill_assignment_ids || []) {
    if (a?.bill_entry_id) byBill.set(String(a.bill_entry_id?._id ?? a.bill_entry_id), a);
  }
  return (inward?.bill_entry_ids || []).map((b: any) => {
    const a = byBill.get(String(b._id));
    if (!a) return b; // old inward without assignments: it took the whole bill
    const ratio = assignedRatio(b, a);
    const share: any = {
      ...b,
      total_bags: a.assigned_bags ?? b.total_bags,
      bill_weight: a.assigned_weight ?? b.bill_weight,
      _fullBill: b,
    };
    for (const key of MONEY_FIELDS) share[key] = n(b[key]) * ratio;
    return share;
  });
};
