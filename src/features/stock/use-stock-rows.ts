import { useMemo } from 'react';

import { newRow, totalOf, type StockRow } from './rows';
import { useSyncedState } from '@/hooks/use-synced-state';
import { sameRows, summarizeChanges, type Qty } from '@/lib/edit-modes';

const SAME: (keyof StockRow)[] = ['id', 'ledger', 'bags', 'weight', 'date'];

/**
 * The stock rows of a record being edited, against what is saved.
 *
 * A saved row marked for deletion stays in the list until it is saved, so it
 * can be brought back. `version` starts over from `saved` when it changes.
 */
export function useStockRows(version: string, saved: StockRow[]) {
  const [{ rows, removed }, setState] = useSyncedState(version, () => ({ rows: saved, removed: [] as string[] }));

  const setRows = (change: (rows: StockRow[]) => StockRow[]) =>
    setState((current) => ({ ...current, rows: change(current.rows) }));

  const kept = useMemo(() => rows.filter((row) => !removed.includes(row.key)), [rows, removed]);
  const changes = useMemo(() => summarizeChanges(saved, kept), [saved, kept]);

  return {
    rows,
    /** Without those marked for deletion. */
    kept,
    total: totalOf(kept),
    changes,
    dirty: removed.length > 0 || !sameRows(rows, saved, SAME),
    savedRow: (row: StockRow) => saved.find((other) => other.id !== undefined && other.id === row.id),
    isRemoved: (row: StockRow) => removed.includes(row.key),
    add: (row: Omit<StockRow, 'key'>) => setRows((current) => [...current, newRow(row)]),
    change: (key: string, patch: Partial<Qty & { date: string }>) =>
      setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row))),
    /** Takes out a row that was never saved. */
    drop: (key: string) => setRows((current) => current.filter((row) => row.key !== key)),
    /** Marks a saved row for deletion, or brings it back as it was saved. */
    toggleRemoved: (key: string) =>
      setState((current) => {
        if (current.removed.includes(key)) {
          return { ...current, removed: current.removed.filter((other) => other !== key) };
        }
        const base = saved.find((row) => row.key === key);
        return {
          rows: current.rows.map((row) => (row.key === key && base ? base : row)),
          removed: [...current.removed, key],
        };
      }),
    reset: () => setState({ rows: saved, removed: [] }),
  };
}

export type StockRows = ReturnType<typeof useStockRows>;
