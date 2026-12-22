import { View } from 'react-native';

import { Button } from './ui/button';
import { Segmented } from './ui/misc';
import { ActionBar } from './ui/screen';
import { Text } from './ui/text';
import { useTheme } from '@/theme';

export interface EditMode<T extends string> {
  value: T;
  label: string;
  /** One line on what this mode can and cannot change. */
  hint: string;
}

/** The tabs that pick what an edit may change; only one aspect at a time. */
export function EditModes<T extends string>({
  modes,
  value,
  onChange,
}: {
  modes: EditMode<T>[];
  value: T;
  onChange: (mode: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Segmented value={value} options={modes} onChange={(mode) => mode !== value && onChange(mode)} />
      <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">
        {modes.find((mode) => mode.value === value)?.hint}
      </Text>
    </View>
  );
}

/**
 * The foot of a screen that stays open after saving. It says what is waiting
 * to be saved, so an unsaved change is hard to miss.
 */
export function SaveBar({
  dirty,
  saving,
  label,
  summary,
  idle,
  onSave,
  onDiscard,
}: {
  dirty: boolean;
  saving: boolean;
  label: string;
  /** What the pending change amounts to. */
  summary: string;
  /** Shown while nothing has changed. */
  idle: string;
  onSave: () => void;
  onDiscard?: () => void;
}) {
  const theme = useTheme();
  return (
    <>
      <View
        style={{
          paddingVertical: theme.spacing.sm,
          paddingHorizontal: theme.spacing.lg,
          backgroundColor: dirty ? theme.colors.warningSoft : theme.colors.surfaceAlt,
        }}
      >
        <Text variant="caption" tone={dirty ? 'default' : 'muted'} accessibilityLiveRegion="polite">
          {dirty && (
            <Text variant="label" tone="warning">
              {'Not saved  '}
            </Text>
          )}
          {dirty ? summary : idle}
        </Text>
      </View>
      <ActionBar>
        {dirty && onDiscard && <Button label="Discard" variant="outline" disabled={saving} onPress={onDiscard} />}
        <Button label={label} style={{ flex: 1 }} loading={saving} disabled={!dirty} onPress={onSave} />
      </ActionBar>
    </>
  );
}
