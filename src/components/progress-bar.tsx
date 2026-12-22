import { View } from 'react-native';

import { Text } from './ui/text';
import { useTheme } from '@/theme';

/** How much of something is done, with the words that say so. */
export function ProgressBar({ value, label }: { value: number; label: string }) {
  const theme = useTheme();
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <View style={{ gap: 4 }}>
      <View
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        style={{ height: 6, borderRadius: 3, backgroundColor: theme.colors.surfaceAlt, overflow: 'hidden' }}
      >
        <View
          style={{
            width: `${percent}%`,
            height: 6,
            backgroundColor: percent >= 100 ? theme.colors.success : theme.colors.primary,
          }}
        />
      </View>
      <Text variant="micro" tone="muted">
        {label}
      </Text>
    </View>
  );
}
