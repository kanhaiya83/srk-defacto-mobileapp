import { Ionicons } from '@expo/vector-icons';
import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Badge, type BadgeTone } from './ui/badge';
import { IconButton } from './ui/button';
import { Card } from './ui/card';
import { Text } from './ui/text';
import { useTheme } from '@/theme';

/**
 * One line of a form that has several: closed it reads as a summary, open it
 * shows its fields. A long table of inputs becomes a list that fits a phone.
 */
export function LineCard({
  index,
  name = 'entry',
  title,
  subtitle,
  badge,
  problem,
  value,
  open,
  onToggle,
  onRemove,
  children,
}: {
  index: number;
  /** What a line is called: "Remove entry 2". */
  name?: string;
  title: string;
  subtitle?: string;
  badge?: { label: string; tone?: BadgeTone };
  /** What is wrong with the line; shown even when it is closed. */
  problem?: string;
  /** The figure on the right, e.g. "40 bags". */
  value?: string;
  open: boolean;
  onToggle: () => void;
  onRemove?: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const tone = problem ? theme.colors.danger : theme.colors.primary;

  return (
    <Card padded={false} style={problem ? { borderColor: theme.colors.danger, borderWidth: 1.5 } : undefined}>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          aria-expanded={open}
          accessibilityLabel={[
            `${name[0].toUpperCase()}${name.slice(1)} ${index + 1}`,
            title,
            value,
            badge?.label,
            problem ?? subtitle,
          ]
            .filter(Boolean)
            .join(', ')}
          onPress={onToggle}
          style={({ pressed }) => ({
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.md,
            minHeight: 60,
            paddingVertical: theme.spacing.md,
            paddingLeft: theme.spacing.lg,
            borderRadius: theme.radius.lg,
            backgroundColor: pressed ? theme.colors.surfaceAlt : 'transparent',
          })}
        >
          <View
            style={[styles.number, { backgroundColor: problem ? theme.colors.dangerSoft : theme.colors.primarySoft }]}
          >
            <Text variant="micro" style={{ color: tone }}>
              {index + 1}
            </Text>
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text variant="bodyStrong">{title}</Text>
            {!!(problem ?? subtitle) && (
              <Text variant="caption" tone={problem ? 'danger' : 'muted'}>
                {problem ?? subtitle}
              </Text>
            )}
            {badge && <Badge {...badge} style={{ marginTop: 4 }} />}
          </View>
          {!!value && (
            <Text variant="bodyStrong" numeric>
              {value}
            </Text>
          )}
          <Ionicons
            name={open ? 'chevron-up' : 'chevron-down'}
            size={18}
            color={theme.colors.faintText}
            style={{ marginRight: onRemove ? 0 : theme.spacing.lg }}
          />
        </Pressable>
        {onRemove && (
          <IconButton
            icon="trash-outline"
            tone="danger"
            accessibilityLabel={`Remove ${name} ${index + 1}`}
            onPress={onRemove}
          />
        )}
      </View>
      {open && (
        <Animated.View
          entering={FadeIn.duration(160)}
          style={{ paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.lg, gap: theme.spacing.lg }}
        >
          {children}
        </Animated.View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  number: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
