/**
 * The weigh bridge entry a GRN was made from. A GRN keeps the entry's visible
 * number (`wbi_id`), not its database id; the id is matched too for old rows.
 */
export const wbiOfGrn = <T extends { _id: string; wbi_id: string }>(
  wbis: T[] | undefined,
  grn: { wbi_id?: string } | null | undefined
): T | undefined =>
  grn?.wbi_id
    ? wbis?.find((w) => w.wbi_id === grn.wbi_id) ?? wbis?.find((w) => w._id === grn.wbi_id)
    : undefined;
