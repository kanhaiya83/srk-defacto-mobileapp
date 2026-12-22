/**
 * Ordering for lists. "Newest" and "Oldest" mirror the web client's
 * `RecencySort`; the other orders stand in for its sortable table columns.
 */

export type RecencyOrder = 'newest' | 'oldest';
export type SortValue = string | number | Date | null | undefined;

const toTime = (raw: unknown): number => {
  if (raw === undefined || raw === null || raw === '') return NaN;
  return new Date(raw as string).getTime();
};

const numericId = (raw: unknown): number => {
  if (raw === undefined || raw === null) return NaN;
  return Number(String(raw).replace(/[^0-9.]/g, ''));
};

/**
 * Sort by when a record was made: `getKey` if given, else `createdAt`, else the
 * business `date`. Ties fall to the entry number, then to the Mongo id (which
 * is time-ordered), so the order is stable when timestamps are equal.
 */
export function sortByRecency<T>(
  items: readonly T[] | null | undefined,
  order: RecencyOrder = 'newest',
  getKey?: (item: T) => unknown
): T[] {
  if (!items) return [];
  const dir = order === 'newest' ? -1 : 1;
  const time = (item: T) => {
    const r = item as Record<string, unknown>;
    const t = toTime(getKey ? getKey(item) : (r.createdAt ?? r.date));
    return Number.isNaN(t) ? 0 : t;
  };
  return [...items].sort((a, b) => {
    const va = time(a);
    const vb = time(b);
    if (va !== vb) return dir * (va - vb);

    const ra = a as Record<string, unknown>;
    const rb = b as Record<string, unknown>;
    const na = numericId(ra.entry_no);
    const nb = numericId(rb.entry_no);
    if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return dir * (na - nb);

    const ia = String(ra._id ?? ra.id ?? '');
    const ib = String(rb._id ?? rb.id ?? '');
    return ia === ib ? 0 : dir * (ia < ib ? -1 : 1);
  });
}

const isBlank = (v: SortValue): boolean =>
  v === null || v === undefined || v === '' || (typeof v === 'number' && Number.isNaN(v));

export function compareValues(a: SortValue, b: SortValue): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (a instanceof Date || b instanceof Date) return (toTime(a) || 0) - (toTime(b) || 0);
  // Digit runs compare as numbers so "GRN-2" sorts before "GRN-10". Done by hand:
  // `localeCompare` with `numeric` is not honoured by every Hermes build.
  return naturalCompare(String(a).toLowerCase(), String(b).toLowerCase());
}

function naturalCompare(a: string, b: string): number {
  const pa = a.match(/\d+|\D+/g) ?? [];
  const pb = b.match(/\d+|\D+/g) ?? [];
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    if (pa[i] === pb[i]) continue;
    const na = Number(pa[i]);
    const nb = Number(pb[i]);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) {
      if (na !== nb) return na - nb;
      continue;
    }
    return pa[i] < pb[i] ? -1 : 1;
  }
  return pa.length - pb.length;
}

/** Sort by a value. Rows without one always go last, whichever way round. */
export function sortByValue<T>(items: readonly T[], value: (item: T) => SortValue, dir: 'asc' | 'desc'): T[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    const ba = isBlank(va);
    const bb = isBlank(vb);
    if (ba || bb) return ba === bb ? 0 : ba ? 1 : -1;
    return sign * compareValues(va, vb);
  });
}

/** Every word typed must appear somewhere in the row's searchable values. */
export function searchItems<T>(items: readonly T[], query: string, fields: (item: T) => unknown[]): readonly T[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return items;
  return items.filter((item) => {
    const text = fields(item)
      .filter((v) => v !== null && v !== undefined)
      .join(' ')
      .toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}
