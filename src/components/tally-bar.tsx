import { View } from 'react-native';

import { Text } from './ui/text';
import { useTheme } from '@/theme';

export interface Tally {
  label: string;
  value: string;
  tone?: 'default' | 'success' | 'warning' | 'danger';
}

/**
 * Running totals pinned above a form's buttons, for the question the form is
 * really asking: has every bag been accounted for?
 */
export function TallyBar({ items }: { items: Tally[] }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={items.map(({ label, value }) => `${label} ${value}`).join(', ')}
      style={{
        flexDirection: 'row',
        justifyContent: 'space-around',
        gap: theme.spacing.sm,
        paddingVertical: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
        backgroundColor: theme.colors.surfaceAlt,
      }}
    >
      {items.map(({ label, value, tone }) => (
        <View key={label} style={{ alignItems: 'center', gap: 1, flexShrink: 1 }}>
          <Text variant="bodyStrong" tone={tone} numeric numberOfLines={1}>
            {value}
          </Text>
          <Text variant="micro" tone="muted" style={{ textAlign: 'center' }}>
            {label.toUpperCase()}
          </Text>
        </View>
      ))}
    </View>
  );
}
