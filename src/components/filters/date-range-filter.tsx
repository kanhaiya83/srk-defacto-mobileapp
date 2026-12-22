import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { Button, IconButton } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Field } from '@/components/ui/field';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import type { DateRangeFilter as Filter } from '@/hooks/use-date-range-filter';
import { PRESETS, choiceLabel, normaliseRange, rangeSummary, resolvePreset, type RangeChoice } from '@/lib/date-range';
import { formatRange, type Day } from '@/lib/ist-date';
import { useTheme } from '@/theme';

/**
 * A list's date filter: a button that says what is in force, and a sheet with
 * quick ranges, a custom range, and — when the list has more than one date —
 * which date to filter by. Quick ranges apply at once; a custom one on "Apply".
 */
export function DateRangeFilter({ filter, loading }: { filter: Filter; loading?: boolean }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const { isActive, choice, range, fieldLabel } = filter;
  const label = isActive ? `${fieldLabel}: ${choiceLabel(choice)}` : 'All dates';

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Filter by date. ${label}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          flexShrink: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.sm,
          minHeight: 44,
          paddingHorizontal: theme.spacing.md,
          borderRadius: theme.radius.md,
          borderWidth: 1,
          borderColor: isActive ? theme.colors.primary : theme.colors.border,
          backgroundColor: pressed
            ? theme.colors.surfaceAlt
            : isActive
              ? theme.colors.primarySoft
              : theme.colors.surface,
        })}
      >
        {loading ? (
          <ActivityIndicator size="small" color={theme.colors.primary} aria-hidden />
        ) : (
          <Ionicons
            name="calendar-outline"
            size={17}
            color={isActive ? theme.colors.primary : theme.colors.mutedText}
          />
        )}
        <View style={{ flexShrink: 1 }}>
          <Text variant="label" tone={isActive ? 'primary' : 'muted'} numberOfLines={1}>
            {label}
          </Text>
          {isActive && choice.kind === 'preset' && range && (
            <Text variant="micro" tone="muted" numberOfLines={1}>
              {formatRange(range.from, range.to)}
            </Text>
          )}
        </View>
      </Pressable>
      {isActive && <IconButton icon="close" size={44} accessibilityLabel="Clear date filter" onPress={filter.clear} />}

      <Sheet open={open} onClose={() => setOpen(false)} title="Filter by date">
        {open && <Panel filter={filter} onDone={() => setOpen(false)} />}
      </Sheet>
    </View>
  );
}

function Panel({ filter, onDone }: { filter: Filter; onDone: () => void }) {
  const theme = useTheme();
  const [field, setField] = useState(filter.field);
  const [from, setFrom] = useState<Day | ''>(filter.range?.from ?? '');
  const [to, setTo] = useState<Day | ''>(filter.range?.to ?? '');

  const start = from || to;
  const custom = start ? normaliseRange(start, to || start) : null;
  const activePreset = filter.choice.kind === 'preset' && field === filter.field ? filter.choice.preset : null;

  const apply = (choice: RangeChoice) => {
    filter.apply(choice, field);
    onDone();
  };

  return (
    <>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.lg,
          gap: theme.spacing.lg,
        }}
      >
        {filter.fields.length > 1 && (
          <View style={{ gap: theme.spacing.xs }}>
            <Text variant="label" tone="muted">
              Filter by
            </Text>
            <View
              role="radiogroup"
              aria-label="Filter by"
              style={{
                flexDirection: 'row',
                padding: 3,
                borderRadius: theme.radius.md,
                backgroundColor: theme.colors.surfaceAlt,
              }}
            >
              {filter.fields.map((option) => {
                const on = option.value === field;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    aria-checked={on}
                    onPress={() => setField(option.value)}
                    style={{
                      flex: 1,
                      minHeight: 42,
                      alignItems: 'center',
                      justifyContent: 'center',
                      paddingHorizontal: theme.spacing.sm,
                      borderRadius: theme.radius.sm,
                      backgroundColor: on ? theme.colors.surface : 'transparent',
                    }}
                  >
                    <Text variant="label" tone={on ? 'default' : 'muted'} numberOfLines={1}>
                      {option.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
          <PresetButton
            label="All dates"
            hint="No date filter"
            active={!filter.isActive}
            onPress={() => apply({ kind: 'all' })}
          />
          {PRESETS.map((preset) => {
            const days = resolvePreset(preset.key, filter.today);
            return (
              <PresetButton
                key={preset.key}
                label={preset.label}
                hint={formatRange(days.from, days.to)}
                active={activePreset === preset.key}
                onPress={() => apply({ kind: 'preset', preset: preset.key })}
              />
            );
          })}
        </View>

        <View style={{ gap: theme.spacing.md }}>
          <Text variant="bodyStrong">Custom range</Text>
          <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
            <Field label="From" style={{ flex: 1 }}>
              <DateField
                value={from}
                placeholder="First day"
                clearable
                onChange={(day) => {
                  setFrom(day);
                  if (day && to && day > to) setTo(day);
                }}
              />
            </Field>
            <Field label="To" style={{ flex: 1 }}>
              <DateField
                value={to}
                placeholder="Last day"
                clearable
                onChange={(day) => {
                  setTo(day);
                  if (day && from && day < from) setFrom(day);
                }}
              />
            </Field>
          </View>
          <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">
            {custom ? rangeSummary(custom) : 'Pick a quick range, or choose your own first and last day.'}
          </Text>
        </View>
      </ScrollView>

      <View
        style={{
          paddingHorizontal: theme.spacing.lg,
          paddingTop: theme.spacing.md,
          borderTopWidth: 1,
          borderTopColor: theme.colors.border,
        }}
      >
        <Button
          label="Apply"
          fullWidth
          disabled={!custom}
          onPress={() => {
            if (!custom) return;
            // Only "Filter by" was changed: the quick range stays a quick range.
            const untouched = filter.range && custom.from === filter.range.from && custom.to === filter.range.to;
            apply(untouched ? filter.choice : { kind: 'custom', ...custom });
          }}
        />
      </View>
    </>
  );
}

function PresetButton({
  label,
  hint,
  active,
  onPress,
}: {
  label: string;
  hint: string;
  active: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${label} ${hint}`}
      aria-checked={active}
      onPress={onPress}
      style={({ pressed }) => ({
        flexGrow: 1,
        flexBasis: '46%',
        minHeight: 52,
        justifyContent: 'center',
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        borderRadius: theme.radius.md,
        borderWidth: 1,
        borderColor: active ? theme.colors.primary : theme.colors.border,
        backgroundColor: active ? theme.colors.primarySoft : pressed ? theme.colors.surfaceAlt : 'transparent',
      })}
    >
      <Text variant="label" tone={active ? 'primary' : 'default'}>
        {label}
      </Text>
      <Text variant="micro" tone="muted" style={{ fontWeight: '400' }}>
        {hint}
      </Text>
    </Pressable>
  );
}
