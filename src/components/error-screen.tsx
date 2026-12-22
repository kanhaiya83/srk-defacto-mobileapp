import type { ErrorBoundaryProps } from 'expo-router';
import { useColorScheme, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { ThemeProvider } from '@/theme';
import { darkColors, lightColors } from '@/theme/tokens';

/** Shown in place of the app when a screen crashes, so nobody is left with a blank one. */
export function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const colors = useColorScheme() === 'dark' ? darkColors : lightColors;
  return (
    <ThemeProvider>
      <View style={{ flex: 1, justifyContent: 'center', gap: 16, padding: 24, backgroundColor: colors.background }}>
        <Text variant="title" accessibilityRole="header">
          Something went wrong
        </Text>
        <Text tone="muted">
          This screen stopped working. Anything you had already saved is safe. Try again, and if it keeps happening tell
          your administrator what is written below.
        </Text>
        <Text variant="mono" tone="danger" selectable>
          {error.message}
        </Text>
        <Button label="Try again" icon="refresh" fullWidth onPress={() => void retry()} />
      </View>
    </ThemeProvider>
  );
}
