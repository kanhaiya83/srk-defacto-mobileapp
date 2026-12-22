/**
 * Default and pinned entries on the dropdown masters (commodity, grade, vendor, ...).
 *
 *  - A master has at most one *default*. Forms pre-select it when a new record is started.
 *  - A master can have any number of *pinned* entries. Dropdowns list them first, marked with a pin.
 *
 * The flags live on the master records and are set from each master's list page.
 */

export interface MasterFlags {
  is_default?: boolean;
  is_pinned?: boolean;
}

/** Pinned entries first. Everything else keeps the order it came in, and so do the pins among themselves. */
export function pinnedFirst<T extends MasterFlags>(items: readonly T[]): T[] {
  const pinned: T[] = [];
  const rest: T[] = [];
  for (const item of items) (item.is_pinned ? pinned : rest).push(item);
  return pinned.concat(rest);
}

/**
 * Wraps a sort comparator so pinned entries stay on top: pinned before unpinned, then `compare`
 * inside each group. For the dropdowns that re-sort their options alphabetically (an entry with
 * no pin flag, such as a sub-location, counts as unpinned).
 */
export const pinnedThen =
  <T>(compare: (a: T, b: T) => number) =>
  (a: T, b: T): number =>
    Number(!!(b as MasterFlags).is_pinned) - Number(!!(a as MasterFlags).is_pinned) || compare(a, b);

/** The master's default entry, if one is set. */
export function defaultOf<T extends MasterFlags>(items: readonly T[] | undefined): T | undefined {
  return items?.find((item) => item.is_default);
}

/**
 * The id a new record should start with: the master's default when it is one of `options`
 * (a dependent dropdown may not offer it), otherwise nothing.
 */
export function defaultIdFrom<T extends MasterFlags & { _id: string }>(
  options: readonly T[] | undefined
): string | undefined {
  return defaultOf(options)?._id;
}
