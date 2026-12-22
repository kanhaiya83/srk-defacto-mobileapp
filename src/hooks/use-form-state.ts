import { useSyncedState } from './use-synced-state';

/**
 * A form's values, and whether the user has changed any of them.
 *
 * `key` identifies the record behind the form, or is null while it loads; the
 * form starts again from `seed` when it changes.
 */
export function useFormState<T extends object>(key: string | null, seed: () => T) {
  const [{ values, dirty }, setState] = useSyncedState(key, () => ({ values: seed(), dirty: false }));

  const write = (patch: Partial<T> | ((current: T) => Partial<T>), byUser: boolean) =>
    setState((current) => ({
      values: { ...current.values, ...(typeof patch === 'function' ? patch(current.values) : patch) },
      dirty: current.dirty || byUser,
    }));

  return {
    values,
    dirty,
    set: (patch: Partial<T> | ((current: T) => Partial<T>)) => write(patch, true),
    /** For what the app fills in by itself, which is nothing to lose. */
    fill: (patch: Partial<T> | ((current: T) => Partial<T>)) => write(patch, false),
    reset: () => setState({ values: seed(), dirty: false }),
  };
}

export type FormState<T extends object> = ReturnType<typeof useFormState<T>>;
