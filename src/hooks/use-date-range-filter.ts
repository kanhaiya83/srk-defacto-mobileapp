import { useCallback, useMemo } from 'react';
import { create } from 'zustand';

import { useTodayIST } from './use-today-ist';
import {
  ALL_DATES,
  resolveChoice,
  type DateRangeQuery,
  type DateRangeState,
  type DayRange,
  type RangeChoice,
} from '@/lib/date-range';
import type { Day } from '@/lib/ist-date';

export interface DateFieldOption {
  /** The API's `date_field`: the list's own date field, or "createdAt". */
  value: string;
  /** "GRN date", "Created on". */
  label: string;
}

/** Fields most lists offer: their own date, then when the record was created. */
export const entryDateFields = (label: string): DateFieldOption[] => [
  { value: 'date', label },
  { value: 'createdAt', label: 'Created on' },
];

export const CREATED_ON_FIELD: DateFieldOption[] = [{ value: 'createdAt', label: 'Created on' }];

export interface DateRangeFilter {
  /** The current choice, with `field` resolved to one this list offers. */
  choice: RangeChoice;
  field: string;
  fieldLabel: string;
  fields: DateFieldOption[];
  /** Concrete IST days, or null for all dates. */
  range: DayRange | null;
  /** What to send to the list endpoint, or null to fetch everything. */
  query: DateRangeQuery | null;
  isActive: boolean;
  today: Day;
  apply: (choice: RangeChoice, field: string) => void;
  clear: () => void;
}

/**
 * Each list's last choice, kept until the app is closed: opening a record and
 * coming back — or leaving the list altogether — keeps the filter, but a fresh
 * start never opens on a list that is quietly missing records.
 */
const useSavedFilters = create<Record<string, DateRangeState>>()(() => ({}));

/** Forget every list's filter, when someone signs out. */
export const resetDateFilters = () => useSavedFilters.setState({}, true);

/**
 * A list's date-range filter. Quick picks are kept by name and resolved against
 * today's IST day, so "Last 7 days" rolls over at IST midnight.
 */
export function useDateRangeFilter({
  storageKey,
  fields,
}: {
  /** One key per page (tabs that share a list may share one). */
  storageKey: string;
  /** Dates this list can be filtered by; the first is the default. */
  fields: DateFieldOption[];
}): DateRangeFilter {
  const today = useTodayIST();
  const state = useSavedFilters((s) => s[storageKey]) ?? ALL_DATES;
  const option = fields.find((f) => f.value === state.field) ?? fields[0];
  const range = resolveChoice(state.choice, today);

  const apply = useCallback(
    (choice: RangeChoice, field: string) =>
      useSavedFilters.setState({ [storageKey]: { choice, field: choice.kind === 'all' ? null : field } }),
    [storageKey]
  );
  const clear = useCallback(() => apply({ kind: 'all' }, ''), [apply]);

  // Stable while the days and field are unchanged, so query keys don't churn.
  const from = range?.from;
  const to = range?.to;
  const field = option.value;
  const query = useMemo<DateRangeQuery | null>(
    () => (from && to ? { from, to, date_field: field } : null),
    [from, to, field]
  );

  return {
    choice: state.choice,
    field,
    fieldLabel: option.label,
    fields,
    range,
    query,
    isActive: range !== null,
    today,
    apply,
    clear,
  };
}
