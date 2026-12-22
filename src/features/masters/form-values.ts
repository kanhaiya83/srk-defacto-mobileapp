import { objectId } from '@/lib/object-id';

import { stateName, type MasterConfig, type MasterField } from './registry';

/** Values of a master form: what it starts with, what is wrong with it, what is sent. */

type Values = Record<string, unknown>;

export const blankRow = (field: MasterField): Record<string, string> => ({
  ...Object.fromEntries((field.itemFields ?? []).map((sub) => [sub.key, ''])),
  ...(field.rowId ? { id: objectId() } : {}),
});

export function emptyValueFor(field: MasterField): unknown {
  switch (field.type) {
    case 'reference-multi':
      return [];
    case 'options':
      return field.multiple ? [] : '';
    case 'string-list':
    case 'phone-list':
      return [''];
    case 'object-list':
      return field.atLeastOneRow ? [blankRow(field)] : [];
    default:
      return '';
  }
}

/** The form's starting values, from a stored record or blank. */
export function initialValues(config: MasterConfig, record: Values | null | undefined, initial?: Values): Values {
  return Object.fromEntries(
    config.fields.map((field) => {
      const value = record?.[field.key] ?? initial?.[field.key];
      if (value === undefined || value === null) return [field.key, emptyValueFor(field)];
      // An empty list still needs a visible row to type into.
      if (Array.isArray(value) && value.length === 0) return [field.key, emptyValueFor(field)];
      if (config.key === 'vendor' && field.key === 'state') return [field.key, stateName(value)];
      return [field.key, value];
    })
  );
}

const isBlank = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.every(isBlank));

/** The first thing wrong, in field order. */
export function firstValidationError(config: MasterConfig, values: Values): { key: string; message: string } | null {
  for (const field of config.fields) {
    if (field.required && !field.readOnly && isBlank(values[field.key])) {
      return { key: field.key, message: `${field.label} is required` };
    }
  }
  return config.validate?.(values) ?? null;
}

/** Drops the empty rows people leave behind in list fields. */
export function cleanPayload(fields: MasterField[], values: Values): Values {
  const payload: Values = {};
  for (const field of fields) {
    if (field.readOnly) continue;
    const value = values[field.key];

    if (field.type === 'string-list' || field.type === 'phone-list') {
      payload[field.key] = ((value as string[]) ?? []).map((entry) => entry?.trim()).filter(Boolean);
    } else if (field.type === 'object-list') {
      const keys = (field.itemFields ?? []).map((sub) => sub.key);
      payload[field.key] = ((value as Record<string, string>[]) ?? []).filter((row) =>
        keys.some((key) => row[key]?.trim())
      );
    } else if (field.type === 'number') {
      // Null, not absent: an absent field would silently keep its old value.
      payload[field.key] = isBlank(value) ? null : Number(value);
    } else if (field.type === 'date') {
      payload[field.key] = value || null;
    } else {
      payload[field.key] = typeof value === 'string' ? value.trim() : value;
    }
  }
  return payload;
}
