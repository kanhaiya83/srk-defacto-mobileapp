import { useState } from 'react';

import { cleanPayload, firstValidationError, initialValues } from './form-values';
import type { MasterConfig } from './registry';
import { useCreateResource, useUpdateResource, type MasterRecord } from './use-resource';
import { getErrorMessage } from '@/api/request';
import { toast } from '@/components/ui/toast';
import { useSyncedState } from '@/hooks/use-synced-state';

/**
 * State of a master form, shared by its own screen and the "add new" sheet.
 *
 * Validation runs on submit rather than on every keystroke: flagging fifteen
 * fields red as someone moves through them reads as nagging. The first field at
 * fault is named in a toast and marked in place.
 */
export function useMasterForm({
  config,
  record,
  initial,
  onSaved,
}: {
  config: MasterConfig;
  /** The record to edit; null for a new one; undefined while it loads. */
  record: MasterRecord | null | undefined;
  initial?: Record<string, unknown>;
  onSaved: (id: string) => void;
}) {
  const isNew = record === null;
  const create = useCreateResource(config.resource);
  const update = useUpdateResource(config.resource);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [edited, setEdited] = useState<ReadonlySet<string>>(new Set());
  const [values, setValues] = useSyncedState<Record<string, unknown>>(
    isNew ? `new:${config.key}` : (record?._id ?? null),
    () => initialValues(config, record, initial)
  );

  const change = (key: string, value: unknown) => {
    setEdited((current) => new Set(current).add(key));
    setValues((current) => {
      const next = { ...current, [key]: value };
      return isNew ? { ...next, ...config.derive?.(key, next, edited) } : next;
    });
    if (error?.key === key) setError(null);
  };

  /** Fills a field without counting it as the user's edit. */
  const fill = (key: string, value: unknown) => setValues((current) => ({ ...current, [key]: value }));

  const submit = async () => {
    const failure = firstValidationError(config, values);
    if (failure) {
      setError(failure);
      toast.error(failure.message);
      return;
    }
    setError(null);

    const payload = cleanPayload(config.fields, values);
    const name = config.singular;
    try {
      if (isNew) {
        const created = await create.mutateAsync(payload);
        toast.success(`${name} added`);
        onSaved(created._id);
      } else {
        await update.mutateAsync({ id: record!._id, payload });
        toast.success(`${name} updated`);
        onSaved(record!._id);
      }
    } catch (err) {
      toast.error(isNew ? `Could not add the ${config.noun}` : 'Could not save changes', {
        description: getErrorMessage(err),
      });
    }
  };

  return {
    values,
    change,
    fill,
    error,
    submit,
    isNew,
    recordId: record?._id,
    dirty: edited.size > 0,
    saving: create.isPending || update.isPending,
  };
}
