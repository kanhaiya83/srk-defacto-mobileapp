import { useState } from 'react';
import { type ViewStyle } from 'react-native';

import { MasterCreateSheet } from './master-form';
import { MASTER_CONFIGS } from './registry';
import { Field } from '@/components/ui/field';
import { MultiSelect, Select, type Option } from '@/components/ui/select';
import { useMasterDefault } from '@/hooks/use-master-default';
import { usePermissions } from '@/hooks/use-permissions';

interface MasterFieldProps {
  /** Which master the options come from; decides who may add one from here. */
  module: string;
  label: string;
  required?: boolean;
  options: Option[];
  error?: string;
  hint?: string;
  disabled?: boolean;
  placeholder?: string;
  /** Values a new entry starts with, e.g. the commodity a new grade is for. */
  initial?: Record<string, unknown>;
  /** Hides the "+", for a field where only existing entries make sense. */
  noCreate?: boolean;
  style?: ViewStyle;
}

function useCreateSheet({ module, initial, disabled, noCreate }: MasterFieldProps, onCreated: (id: string) => void) {
  const { can } = usePermissions();
  const [open, setOpen] = useState(false);
  const allowed = !disabled && !noCreate && can(`${module}:create`) && can(`${module}:read`);
  return {
    onCreate: allowed ? () => setOpen(true) : undefined,
    createLabel: `Add ${MASTER_CONFIGS[module].noun}`,
    sheet: open && (
      <MasterCreateSheet module={module} initial={initial} onClose={() => setOpen(false)} onCreated={onCreated} />
    ),
  };
}

const defaultsOf = (options: Option[]) =>
  options.filter((option) => !option.disabled).map((option) => ({ ...option, _id: option.value }));

/**
 * A labelled dropdown of master entries for the operations forms, with the "+"
 * that adds one on the spot.
 */
export function MasterSelect({
  value,
  onChange,
  onDefault,
  clearable,
  ...props
}: MasterFieldProps & {
  value: string;
  onChange: (id: string) => void;
  /** Given on a new record: called with the master's default while the field is empty. */
  onDefault?: (id: string) => void;
  clearable?: boolean;
}) {
  const { sheet, ...create } = useCreateSheet(props, onChange);
  useMasterDefault(defaultsOf(props.options), value, (id) => onDefault?.(id), Boolean(onDefault));
  return (
    <Field label={props.label} required={props.required} error={props.error} hint={props.hint} style={props.style}>
      <Select
        value={value}
        options={props.options}
        onChange={onChange}
        title={props.label}
        placeholder={props.placeholder}
        disabled={props.disabled}
        error={Boolean(props.error)}
        clearable={clearable}
        {...create}
      />
      {sheet}
    </Field>
  );
}

export function MasterMultiSelect({
  values,
  onChange,
  ...props
}: MasterFieldProps & { values: string[]; onChange: (ids: string[]) => void }) {
  const { sheet, ...create } = useCreateSheet(props, (id) => onChange([...values, id]));
  return (
    <Field label={props.label} required={props.required} error={props.error} hint={props.hint} style={props.style}>
      <MultiSelect
        values={values}
        options={props.options}
        onChange={onChange}
        title={props.label}
        placeholder={props.placeholder}
        disabled={props.disabled}
        error={Boolean(props.error)}
        {...create}
      />
      {sheet}
    </Field>
  );
}
