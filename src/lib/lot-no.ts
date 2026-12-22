/**
 * Orders lots by number: "12" < "12-2" < "12-10" < "13". Uses the pre-lot number
 * and sequence when the server sent them, else reads them out of `lot_no`.
 */
export function compareLotNo(
  a: { lot_no: string | number; prelot_no?: number; lot_seq?: number },
  b: { lot_no: string | number; prelot_no?: number; lot_seq?: number }
): number {
  const parts = (l: typeof a): [number, number] => {
    if (l.prelot_no != null && l.lot_seq != null) return [l.prelot_no, l.lot_seq];
    const [head, tail] = String(l.lot_no).split("-");
    return [Number(head) || 0, Number(tail) || 1];
  };
  const [pa, sa] = parts(a);
  const [pb, sb] = parts(b);
  return pa - pb || sa - sb;
}

/** The lot number of a stock row that may be populated or just an id. */
export const lotRefOf = (ledger: unknown): string | undefined =>
  ledger && typeof ledger === "object" ? ((ledger as { lot_ref?: string }).lot_ref || undefined) : undefined;
