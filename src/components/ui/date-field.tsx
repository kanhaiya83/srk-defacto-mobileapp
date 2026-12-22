import DateTimePicker from '@react-native-community/datetimepicker';
import { Ionicons } from '@expo/vector-icons';
import { createElement, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Button } from './button';
import { useFieldInfo } from './field';
import { Sheet } from './sheet';
import { Text } from './text';
import { formatDate } from '@/lib/format';
import { dayToLocalDate, isDay, istDayOf, localDateToDay, todayIST, type Day } from '@/lib/ist-date';
import { useTheme } from '@/theme';

/**
 * Date field.
 *
 * Values are exchanged as `YYYY-MM-DD` strings, exactly as the web forms and
 * the API use them. The picker works in the phone's own time zone, so a day
 * only ever crosses into it by its year, month and day fields.
 */
export function DateField({
  value,
  onChange,
  placeholder = 'Select date',
  disabled,
  error,
  min,
  max,
  clearable,
}: {
  value?: string | null;
  onChange: (value: Day | '') => void;
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
  min?: Day;
  max?: Day;
  clearable?: boolean;
}) {
  const theme = useTheme();
  const field = useFieldInfo();
  const [open, setOpen] = useState(false);
  const day = istDayOf(value);
  const [draft, setDraft] = useState<Date>(() => dayToLocalDate(day || todayIST()));

  const invalid = error || field.invalid;
  const name = field.label ?? placeholder;
  const limits = {
    minimumDate: min ? dayToLocalDate(min) : undefined,
    maximumDate: max ? dayToLocalDate(max) : undefined,
  };

  // The native picker has no web build; the browser's own date box does the job.
  if (Platform.OS === 'web') {
    return createElement('input', {
      type: 'date',
      value: day,
      min,
      max,
      disabled,
      'aria-label': name,
      'aria-invalid': invalid || undefined,
      onChange: (e: { target: { value: string } }) => {
        const next = e.target.value;
        if (next === '' || isDay(next)) onChange(next);
      },
      style: {
        ...theme.typography.body,
        lineHeight: 'normal',
        fontFamily: 'inherit',
        height: 48,
        boxSizing: 'border-box',
        width: '100%',
        padding: '0 12px',
        borderRadius: theme.radius.md,
        border: `${invalid ? 1.5 : 1}px solid ${invalid ? theme.colors.danger : theme.colors.border}`,
        backgroundColor: disabled ? theme.colors.surfaceAlt : theme.colors.surface,
        color: day ? theme.colors.text : theme.colors.faintText,
        colorScheme: theme.dark ? 'dark' : 'light',
        opacity: disabled ? 0.7 : 1,
      },
    });
  }

  const trigger = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${day ? formatDate(day) : 'Not set'}`}
      accessibilityHint={field.message}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={() => {
        setDraft(dayToLocalDate(day || todayIST()));
        setOpen(true);
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 48,
        gap: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.md,
        borderWidth: invalid ? 1.5 : 1,
        borderColor: invalid ? theme.colors.danger : theme.colors.border,
        backgroundColor: disabled || pressed ? theme.colors.surfaceAlt : theme.colors.surface,
        opacity: disabled ? 0.7 : 1,
      })}
    >
      <Ionicons name="calendar-outline" size={17} color={theme.colors.faintText} />
      <Text variant="body" tone={day ? 'default' : 'faint'} style={{ flex: 1 }}>
        {day ? formatDate(day) : placeholder}
      </Text>
      {clearable && day && !disabled && (
        <Pressable
          hitSlop={13}
          accessibilityRole="button"
          accessibilityLabel={`Clear ${name}`}
          onPress={() => onChange('')}
        >
          <Ionicons name="close-circle" size={18} color={theme.colors.faintText} />
        </Pressable>
      )}
    </Pressable>
  );

  // Android's picker is a system dialog: show it directly, no sheet wrapper.
  if (Platform.OS === 'android') {
    return (
      <>
        {trigger}
        {open && (
          <DateTimePicker
            value={draft}
            mode="date"
            display="calendar"
            {...limits}
            onValueChange={(_event, date) => {
              setOpen(false);
              onChange(localDateToDay(date));
            }}
            onDismiss={() => setOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <>
      {trigger}
      <Sheet open={open} onClose={() => setOpen(false)} title={name}>
        <View style={{ paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.lg, gap: theme.spacing.lg }}>
          <DateTimePicker
            value={draft}
            mode="date"
            display="inline"
            themeVariant={theme.dark ? 'dark' : 'light'}
            accentColor={theme.colors.primary}
            {...limits}
            onValueChange={(_event, date) => setDraft(date)}
          />
          <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
            <Button label="Cancel" variant="outline" style={{ flex: 1 }} onPress={() => setOpen(false)} />
            <Button
              label="Set date"
              style={{ flex: 1 }}
              onPress={() => {
                onChange(localDateToDay(draft));
                setOpen(false);
              }}
            />
          </View>
        </View>
      </Sheet>
    </>
  );
}
