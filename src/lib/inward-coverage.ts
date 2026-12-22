interface GrnLike {
  _id: string;
  entries?: { _id: string }[];
}
interface AssignmentLike {
  _id: string;
  grn_id: string;
  grn_entry_item_id: string;
}
interface InwardLike {
  grn_entry_item_id: string;
  /** Ids, or the assignments themselves when the server fills them in. */
  bill_assignment_ids?: (string | { _id: string } | null)[];
}

/**
 * Whether everything billed on a GRN is in stock.
 *
 * One GRN line can make several inwards (one per company), so a line having an
 * inward is not enough: after deleting one of them, the rest must still be
 * offered for creation.
 */
export const isGrnFullyInwarded = (
  grn: GrnLike,
  assignments: AssignmentLike[] | undefined,
  inwards: InwardLike[] | undefined
): boolean => {
  const items = grn.entries || [];
  const itemIds = new Set(items.map((e) => e._id));
  const own = (inwards || []).filter((i) => itemIds.has(i.grn_entry_item_id));
  if (own.length === 0) return false;

  const stocked = new Set(
    own.flatMap((i) => (i.bill_assignment_ids || []).map((a) => String(a && typeof a === "object" ? a._id : a)))
  );
  // Inwards from before assignments were recorded cover their whole line.
  const stockedItems = new Set(own.filter((i) => !i.bill_assignment_ids?.length).map((i) => i.grn_entry_item_id));
  const mine = (assignments || []).filter((a) => a.grn_id === grn._id);
  if (mine.length === 0) return items.every((e) => own.some((i) => i.grn_entry_item_id === e._id));
  return mine.every((a) => stocked.has(a._id) || stockedItems.has(a.grn_entry_item_id));
};
