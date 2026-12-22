import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { blankRow } from './form-values';
import { ReferenceMultiSelect, ReferenceSelect } from './reference';
import { MASTER_CONFIGS, type MasterConfig, type MasterField } from './registry';
import { useMasterForm } from './use-master-form';
import { Button, IconButton } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Field, Input, NumberInput } from '@/components/ui/field';
import { CheckboxRow } from '@/components/ui/misc';
import { PhoneInput } from '@/components/ui/phone-input';
import { MultiSelect, Select } from '@/components/ui/select';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { usePermissions } from '@/hooks/use-permissions';
import { istDayOf } from '@/lib/ist-date';
import { useTheme } from '@/theme';

export function MasterFieldInput({
  field,
  value,
  onChange,
  onDefault,
  recordId,
  error,
}: {
  field: MasterField;
  value: unknown;
  onChange: (value: unknown) => void;
  /** Set on a new record, where reference fields start with the master's default. */
  onDefault?: (value: unknown) => void;
  recordId?: string;
  error?: string;
}) {
  const theme = useTheme();

  // ------------------------------------------------------------- list fields
  if (field.type === 'string-list' || field.type === 'phone-list') {
    const change = (index: number, text: string) => onChange(entries.map((entry, i) => (i === index ? text : entry)));
    const entries = ((value as string[]) ?? ['']).length ? (value as string[]) : [''];
    return (
      <Field label={field.label} required={field.required} error={error} hint={field.hint}>
        <Animated.View layout={LinearTransition.duration(180)} style={{ gap: theme.spacing.sm }}>
          {entries.map((entry, index) => (
            <Animated.View
              key={index}
              entering={FadeIn.duration(160)}
              exiting={FadeOut.duration(120)}
              style={{ flexDirection: 'row', gap: theme.spacing.sm, alignItems: 'center' }}
            >
              {field.type === 'phone-list' ? (
                <PhoneInput
                  label={`${field.itemLabel ?? field.label} ${index + 1}`}
                  value={entry}
                  onChange={(text) => change(index, text)}
                  style={{ flex: 1 }}
                />
              ) : (
                <Input
                  accessibilityLabel={`${field.itemLabel ?? field.label} ${index + 1}`}
                  value={entry}
                  onChangeText={(text) => change(index, text)}
                  placeholder={
                    field.itemLabel === 'Email' ? 'name@example.com' : `${field.itemLabel ?? field.label} ${index + 1}`
                  }
                  keyboardType={field.itemLabel === 'Email' ? 'email-address' : 'default'}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={{ flex: 1 }}
                />
              )}
              {entries.length > 1 && (
                <IconButton
                  icon="close"
                  tone="danger"
                  accessibilityLabel={`Remove ${field.itemLabel ?? 'entry'} ${index + 1}`}
                  onPress={() => onChange(entries.filter((_, i) => i !== index))}
                />
              )}
            </Animated.View>
          ))}
          <AddRowButton
            label={`Add ${field.itemLabel?.toLowerCase() ?? 'another'}`}
            onPress={() => onChange([...entries, ''])}
          />
        </Animated.View>
      </Field>
    );
  }

  if (field.type === 'object-list') {
    const rows = (value as Record<string, string>[]) ?? [];
    const change = (index: number, key: string, text: string) =>
      onChange(rows.map((row, i) => (i === index ? { ...row, [key]: text } : row)));
    const removable = !field.atLeastOneRow || rows.length > 1;

    return (
      <Field label={field.label} required={field.required} error={error} hint={field.hint}>
        <Animated.View layout={LinearTransition.duration(180)} style={{ gap: theme.spacing.md }}>
          {rows.length === 0 && !!field.emptyNote && (
            <Text variant="caption" tone="muted">
              {field.emptyNote}
            </Text>
          )}
          {rows.map((row, index) => (
            <Animated.View
              key={index}
              entering={FadeIn.duration(160)}
              exiting={FadeOut.duration(120)}
              style={{
                gap: theme.spacing.sm,
                padding: theme.spacing.md,
                borderRadius: theme.radius.md,
                backgroundColor: theme.colors.surfaceAlt,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text variant="label" tone="muted">
                  {(field.itemLabel ?? 'Item').toUpperCase()} {index + 1}
                </Text>
                {removable && (
                  <IconButton
                    icon="trash-outline"
                    tone="danger"
                    size={40}
                    accessibilityLabel={`Remove ${field.itemLabel ?? 'item'} ${index + 1}`}
                    onPress={() => onChange(rows.filter((_, i) => i !== index))}
                  />
                )}
              </View>
              {(field.itemFields ?? []).map((sub) => {
                const name = `${field.itemLabel ?? 'Item'} ${index + 1} ${sub.label.toLowerCase()}`;
                return (
                  <Field key={sub.key} label={sub.label}>
                    {sub.type === 'mobile' ? (
                      <PhoneInput label={name} value={row[sub.key]} onChange={(text) => change(index, sub.key, text)} />
                    ) : (
                      <Input
                        accessibilityLabel={name}
                        value={row[sub.key] ?? ''}
                        placeholder={sub.placeholder}
                        onChangeText={(text) => change(index, sub.key, text)}
                      />
                    )}
                  </Field>
                );
              })}
            </Animated.View>
          ))}
          <AddRowButton
            label={`Add ${field.itemLabel?.toLowerCase() ?? 'row'}`}
            onPress={() => onChange([...rows, blankRow(field)])}
          />
        </Animated.View>
      </Field>
    );
  }

  // -------------------------------------------------------------- references
  if (field.type === 'reference' && field.source) {
    return (
      <ReferenceField field={field} value={value as string} onChange={onChange} onDefault={onDefault} error={error} />
    );
  }

  if (field.type === 'reference-multi' && field.source) {
    return (
      <Field label={field.label} required={field.required} error={error} hint={field.hint}>
        <ReferenceMultiSelect
          source={field.source}
          values={(value as string[]) ?? []}
          onChange={onChange}
          field={field.key}
          exclusiveIn={field.exclusiveIn}
          recordId={recordId}
          title={field.label}
          error={Boolean(error)}
          placeholder={field.placeholder}
        />
      </Field>
    );
  }

  // ------------------------------------------------------------ fixed choices
  if (field.type === 'options') {
    const options = field.options ?? [];

    if (field.multiple) {
      const selected = (value as string[]) ?? [];
      // Two or three choices read better as checkboxes than as a picker sheet.
      if (options.length <= 4) {
        return (
          <Field label={field.label} required={field.required} error={error} hint={field.hint}>
            <View style={{ gap: 2 }}>
              {options.map((option) => (
                <CheckboxRow
                  key={option.value}
                  label={option.label}
                  checked={selected.includes(option.value)}
                  onChange={(checked) =>
                    onChange(checked ? [...selected, option.value] : selected.filter((entry) => entry !== option.value))
                  }
                />
              ))}
            </View>
          </Field>
        );
      }
      return (
        <Field label={field.label} required={field.required} error={error} hint={field.hint}>
          <MultiSelect
            values={selected}
            options={options}
            onChange={onChange}
            title={field.label}
            error={Boolean(error)}
          />
        </Field>
      );
    }

    return (
      <Field label={field.label} required={field.required} error={error} hint={field.hint}>
        <Select
          value={value as string}
          options={options}
          onChange={onChange}
          title={field.label}
          error={Boolean(error)}
          placeholder={field.placeholder ?? 'Select'}
        />
      </Field>
    );
  }

  // --------------------------------------------------------------- scalars
  if (field.type === 'date') {
    return (
      <Field label={field.label} required={field.required} error={error} hint={field.hint}>
        <DateField
          value={istDayOf(value as string)}
          onChange={onChange}
          placeholder={field.placeholder ?? 'Select a date'}
          error={Boolean(error)}
          clearable={!field.required}
        />
      </Field>
    );
  }

  if (field.type === 'number') {
    return (
      <Field label={field.label} required={field.required} error={error} hint={field.hint}>
        <NumberInput
          value={value as number | string}
          onChangeValue={onChange}
          placeholder={field.placeholder ?? '0'}
          suffix={field.suffix}
          error={Boolean(error)}
          readOnly={field.readOnly}
        />
      </Field>
    );
  }

  return (
    <Field label={field.label} required={field.required} error={error} hint={field.hint}>
      <Input
        value={(value as string) ?? ''}
        onChangeText={onChange}
        placeholder={field.placeholder}
        multiline={field.type === 'textarea'}
        keyboardType={field.type === 'phone' ? 'phone-pad' : field.type === 'email' ? 'email-address' : 'default'}
        autoCapitalize={field.type === 'email' ? 'none' : 'sentences'}
        autoCorrect={field.type !== 'email'}
        error={Boolean(error)}
        readOnly={field.readOnly}
      />
    </Field>
  );
}

/** A dropdown of another master, with a button to add an entry without leaving the form. */
function ReferenceField({
  field,
  value,
  onChange,
  onDefault,
  error,
}: {
  field: MasterField;
  value: string;
  onChange: (value: unknown) => void;
  onDefault?: (value: unknown) => void;
  error?: string;
}) {
  const { can } = usePermissions();
  const [adding, setAdding] = useState(false);
  const source = field.source!;
  const canAdd = can(`${source}:create`) && can(`${source}:read`);

  return (
    <Field label={field.label} required={field.required} error={error} hint={field.hint}>
      <ReferenceSelect
        source={source}
        value={value}
        onChange={onChange}
        onDefault={onDefault}
        title={field.label}
        error={Boolean(error)}
        placeholder={field.placeholder}
        onCreate={canAdd ? () => setAdding(true) : undefined}
        createLabel={`Add ${MASTER_CONFIGS[source].noun}`}
      />
      {adding && <MasterCreateSheet module={source} onClose={() => setAdding(false)} onCreated={onChange} />}
    </Field>
  );
}

/** The fields of a master, bound to a `useMasterForm`. */
export function MasterFields({ config, form }: { config: MasterConfig; form: ReturnType<typeof useMasterForm> }) {
  return config.fields.map((field) => (
    <MasterFieldInput
      key={field.key}
      field={field}
      value={form.values[field.key]}
      error={form.error?.key === field.key ? form.error.message : undefined}
      recordId={form.recordId}
      onChange={(next) => form.change(field.key, next)}
      onDefault={form.isNew ? (next) => form.fill(field.key, next) : undefined}
    />
  ));
}

/**
 * Adds a master entry from the middle of another form — the web client's "+"
 * beside a dropdown — and hands back its id, so the new entry can be selected.
 */
export function MasterCreateSheet({
  module,
  initial,
  onClose,
  onCreated,
}: {
  module: string;
  /** Values to start with, e.g. the commodity a new grade is for. */
  initial?: Record<string, unknown>;
  onClose: () => void;
  onCreated?: (id: string) => void;
}) {
  const theme = useTheme();
  const config = MASTER_CONFIGS[module];
  const form = useMasterForm({
    config,
    record: null,
    initial,
    onSaved: (id) => {
      onCreated?.(id);
      onClose();
    },
  });

  return (
    <Sheet
      open
      onClose={onClose}
      title={`New ${config.noun}`}
      footer={
        <>
          <Button label="Cancel" variant="outline" style={{ flex: 1 }} disabled={form.saving} onPress={onClose} />
          <Button label={`Add ${config.noun}`} style={{ flex: 2 }} loading={form.saving} onPress={form.submit} />
        </>
      }
    >
      <SheetBody>
        <MasterFields config={config} form={form} />
      </SheetBody>
    </Sheet>
  );
}

function AddRowButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.spacing.sm,
        paddingVertical: theme.spacing.md,
        borderRadius: theme.radius.md,
        borderWidth: 1,
        borderStyle: 'dashed',
        borderColor: theme.colors.borderStrong,
        backgroundColor: pressed ? theme.colors.surfaceAlt : 'transparent',
      })}
    >
      <Ionicons name="add" size={17} color={theme.colors.primary} />
      <Text variant="label" tone="primary">
        {label}
      </Text>
    </Pressable>
  );
}
