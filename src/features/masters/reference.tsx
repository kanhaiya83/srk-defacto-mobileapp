import { useMemo } from 'react';

import { MultiSelect, Select, type Option } from '@/components/ui/select';
import { useMasterDefault } from '@/hooks/use-master-default';
import { stateName, type NameOf, type ReferenceSource } from './registry';
import { MASTER_SOURCES, useMasterList, useResourceList, type MasterRecord } from './use-resource';

/**
 * Reference fields.
 *
 * Because the fetch lives inside these components, a screen only ever requests
 * the master data it actually renders — a form without a vendor field never
 * asks for vendors.
 */
const detailOf = (source: ReferenceSource, item: MasterRecord): string | undefined => {
  if (source === 'company') return String(item.gst_no ?? '') || undefined;
  if (source === 'vendor') return stateName(item.state) || undefined;
  return undefined;
};

export function useReferenceOptions(source: ReferenceSource) {
  const { data, isLoading } = useMasterList(source);

  const options = useMemo<Option[]>(
    () =>
      (data ?? []).map((item) => ({
        value: item._id,
        label: String(item[MASTER_SOURCES[source].label] ?? 'Unnamed'),
        description: detailOf(source, item),
        is_pinned: item.is_pinned,
        is_default: item.is_default,
      })),
    [data, source]
  );

  return { items: data, options, isLoading };
}

/** Names behind stored ids. Only the sources asked for are fetched. */
export function useReferenceNames(sources: readonly ReferenceSource[]): NameOf {
  const lists = {
    commodity: useMasterList('commodity', sources.includes('commodity')).data,
    company: useMasterList('company', sources.includes('company')).data,
    'bag-type': useMasterList('bag-type', sources.includes('bag-type')).data,
    'bag-grade': useMasterList('bag-grade', sources.includes('bag-grade')).data,
    vendor: useMasterList('vendor', sources.includes('vendor')).data,
  };
  return (source, id) => {
    const item = lists[source]?.find((entry) => entry._id === id);
    return item ? String(item[MASTER_SOURCES[source].label] ?? '') : lists[source] ? 'Unknown' : '…';
  };
}

export function ReferenceSelect({
  source,
  value,
  onChange,
  onDefault,
  placeholder,
  title,
  disabled,
  error,
  onCreate,
  createLabel,
}: {
  source: ReferenceSource;
  value?: string | null;
  onChange: (value: string) => void;
  /** Given on a new record: called with the master's default entry while the field is empty. */
  onDefault?: (value: string) => void;
  placeholder?: string;
  title?: string;
  disabled?: boolean;
  error?: boolean;
  onCreate?: () => void;
  createLabel?: string;
}) {
  const { items, options, isLoading } = useReferenceOptions(source);
  useMasterDefault(items, value, (id) => onDefault?.(id), Boolean(onDefault));
  return (
    <Select
      value={value}
      options={options}
      onChange={onChange}
      title={title}
      placeholder={isLoading ? 'Loading…' : (placeholder ?? 'Select')}
      disabled={disabled || isLoading}
      error={error}
      onCreate={onCreate}
      createLabel={createLabel}
    />
  );
}

export function ReferenceMultiSelect({
  source,
  values,
  onChange,
  exclusiveIn,
  field,
  recordId,
  placeholder,
  title,
  error,
}: {
  source: ReferenceSource;
  values: string[];
  onChange: (values: string[]) => void;
  /** Entries held by another record of this collection are shown but cannot be picked. */
  exclusiveIn?: { resource: string; reason: string };
  field: string;
  recordId?: string;
  placeholder?: string;
  title?: string;
  error?: boolean;
}) {
  const { options, isLoading } = useReferenceOptions(source);
  const others = useResourceList(exclusiveIn?.resource ?? '', Boolean(exclusiveIn));

  const taken = useMemo(
    () =>
      new Set(
        (others.data ?? []).filter((item) => item._id !== recordId).flatMap((item) => (item[field] as string[]) ?? [])
      ),
    [others.data, field, recordId]
  );

  return (
    <MultiSelect
      values={values}
      options={options.map((option) =>
        taken.has(option.value) ? { ...option, disabled: true, description: exclusiveIn?.reason } : option
      )}
      onChange={onChange}
      title={title}
      placeholder={isLoading ? 'Loading…' : (placeholder ?? 'Select')}
      disabled={isLoading}
      error={error}
    />
  );
}
