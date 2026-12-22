import type { UseQueryResult } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

/**
 * A record to seed a form with, as it is on the server now.
 *
 * Lists and details show what was fetched a moment ago while they check for
 * changes. A form cannot: it is filled once, and saving a stale copy would undo
 * whatever someone else changed since.
 */
export function useFreshRecord<T>(query: Pick<UseQueryResult<T>, 'data' | 'refetch'>, enabled: boolean): T | undefined {
  const [checked, setChecked] = useState(false);
  const { refetch } = query;
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    void refetch({ cancelRefetch: false }).finally(() => {
      if (current) setChecked(true);
    });
    return () => {
      current = false;
    };
    // Once per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return checked ? query.data : undefined;
}
