import { useMemo, useState } from 'react';

import type { Option } from '@/components/ui/select';

export interface FieldFilter<Item> {
  key: string;
  label: string;
  options: Option[] | ((values: Record<string, string>) => Option[]);
  /** The filter this one narrows down: a grade needs its commodity first. */
  parent?: string;
  /** The item's values for this filter; it matches when any is the chosen one. */
  of: (item: Item) => (string | null | undefined)[];
}

/**
 * A list's filters by what its rows are about. Changing a filter clears the
 * ones that depend on it.
 */
export function useFieldFilters<Item>(fields: FieldFilter<Item>[]) {
  const [values, setValues] = useState<Record<string, string>>({});
  const active = useMemo(() => fields.filter(({ key }) => values[key]), [fields, values]);

  return {
    fields,
    values,
    count: active.length,
    set: (key: string, value: string) =>
      setValues((current) => {
        const next = { ...current, [key]: value };
        for (const { key: child, parent } of fields) if (parent === key) next[child] = '';
        return next;
      }),
    clear: () => setValues({}),
    apply: (items: Item[]) =>
      active.length ? items.filter((item) => active.every(({ key, of }) => of(item).includes(values[key]))) : items,
  };
}

export type FieldFilterState<Item> = ReturnType<typeof useFieldFilters<Item>>;
