import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import type { FieldFilterState as State } from '@/hooks/use-field-filters';
import { useTheme } from '@/theme';

export type FieldFilterState<Item> = State<Item>;

/** A button saying how many filters are on, and the sheet that holds them. They apply as they are chosen. */
export function FieldFilterButton({
  filter,
  found,
  noun,
}: {
  filter: Pick<FieldFilterState<never>, 'fields' | 'values' | 'count' | 'set' | 'clear'>;
  /** How many rows are left, for the button that closes the sheet. */
  found: number;
  noun: string;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const { fields, values, count, set, clear } = filter;
  const color = count ? theme.colors.primary : theme.colors.mutedText;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={count ? `Filters, ${count} on` : 'Filters'}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.sm,
          minHeight: 44,
          paddingHorizontal: theme.spacing.md,
          borderRadius: theme.radius.md,
          borderWidth: 1,
          borderColor: count ? theme.colors.primary : theme.colors.border,
          backgroundColor: pressed ? theme.colors.surfaceAlt : count ? theme.colors.primarySoft : theme.colors.surface,
        })}
      >
        <Ionicons name="funnel-outline" size={16} color={color} />
        <Text variant="label" style={{ color }}>
          {count ? `Filters (${count})` : 'Filters'}
        </Text>
      </Pressable>

      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Filters"
        footer={
          <>
            <Button label="Clear all" variant="outline" style={{ flex: 1 }} disabled={!count} onPress={clear} />
            <Button label={`Show ${found} ${noun}`} style={{ flex: 2 }} onPress={() => setOpen(false)} />
          </>
        }
      >
        <SheetBody>
          {fields.map(({ key, label, options, parent }) => {
            const waiting = parent && !values[parent];
            return (
              <Field key={key} label={label}>
                <Select
                  value={values[key] ?? ''}
                  options={typeof options === 'function' ? options(values) : options}
                  onChange={(value) => set(key, value)}
                  title={label}
                  placeholder={
                    waiting
                      ? `Choose the ${fields.find((other) => other.key === parent)?.label.toLowerCase()} first`
                      : 'Any'
                  }
                  disabled={Boolean(waiting)}
                  clearable
                />
              </Field>
            );
          })}
        </SheetBody>
      </Sheet>
    </>
  );
}
