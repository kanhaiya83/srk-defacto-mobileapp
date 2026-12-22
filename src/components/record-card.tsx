import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { type ReactNode } from 'react';
import { Platform, Pressable, View, type ViewStyle } from 'react-native';

import { IconButton } from './ui/button';
import { Badge, type BadgeTone } from './ui/badge';
import { Card } from './ui/card';
import { Text } from './ui/text';
import { EM_DASH } from '@/lib/format';
import { useTheme } from '@/theme';

export interface RecordField {
  label: string;
  value?: string | number | null;
  /** Renders in the accent colour — for the number that matters most. */
  emphasis?: boolean;
}

/**
 * The list row for every record in the app.
 *
 * A phone cannot show a twelve-column table, so each row becomes a card: title
 * and status on the first line, then up to four label/value pairs in a grid.
 * Which four is a per-screen decision — the ones an operator scans for.
 *
 * The menu button and the footer sit beside the tappable area, never inside
 * it: a button nested in a button cannot be reached with a screen reader.
 */
export function RecordCard({
  title,
  subtitle,
  badge,
  badges,
  fields = [],
  icon,
  onPress,
  onMenu,
  memos,
  footer,
  accent,
}: {
  title: string;
  subtitle?: string;
  badge?: { label: string; tone?: BadgeTone };
  /** Further badges, wrapped onto their own line under the title. */
  badges?: { label: string; tone?: BadgeTone }[];
  fields?: RecordField[];
  icon?: keyof typeof Ionicons.glyphMap;
  onPress?: () => void;
  onMenu?: () => void;
  /** Photos, videos and notes kept with the record: how many, and what opens them. */
  memos?: { count?: number; onPress: () => void };
  footer?: ReactNode;
  /** Left edge stripe — draws the eye to rows needing attention. */
  accent?: BadgeTone;
}) {
  const theme = useTheme();

  const accentColor = accent
    ? {
        neutral: theme.colors.border,
        primary: theme.colors.primary,
        success: theme.colors.success,
        warning: theme.colors.warning,
        danger: theme.colors.danger,
        info: theme.colors.info,
      }[accent]
    : undefined;

  const content = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.md }}>
        {icon && (
          <View
            style={{
              width: 36,
              height: 36,
              borderRadius: theme.radius.sm,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.colors.surfaceAlt,
            }}
          >
            <Ionicons name={icon} size={18} color={theme.colors.mutedText} />
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={2}>
            {title}
          </Text>
          {!!subtitle && (
            <Text variant="caption" tone="muted" numberOfLines={2}>
              {subtitle}
            </Text>
          )}
        </View>
        {badge && <Badge label={badge.label} tone={badge.tone} />}
        {(onMenu || memos) && <View style={{ width: (onMenu ? 28 : 0) + (memos ? (memos.count ? 48 : 34) : 0) }} />}
      </View>

      {!!badges?.length && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {badges.map((item) => (
            <Badge key={item.label} label={item.label} tone={item.tone} />
          ))}
        </View>
      )}

      {fields.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: theme.spacing.md }}>
          {fields.map((field) => (
            <View key={field.label} style={{ width: '50%', paddingRight: theme.spacing.md, gap: 1 }}>
              <Text variant="micro" tone="faint" numberOfLines={1}>
                {field.label.toUpperCase()}
              </Text>
              <Text
                variant={field.emphasis ? 'bodyStrong' : 'body'}
                tone={field.emphasis ? 'primary' : 'default'}
                numeric
                numberOfLines={2}
              >
                {field.value === null || field.value === undefined || field.value === ''
                  ? EM_DASH
                  : String(field.value)}
              </Text>
            </View>
          ))}
        </View>
      )}
    </>
  );

  const body = { padding: theme.spacing.lg, gap: theme.spacing.md };

  return (
    <Card padded={false}>
      <View style={{ flexDirection: 'row' }}>
        {accentColor && <View style={{ width: 3, backgroundColor: accentColor }} />}
        <View style={{ flex: 1 }}>
          {onPress ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onPress();
              }}
              style={({ pressed }) => [body, pressed && { backgroundColor: theme.colors.surfaceAlt }]}
            >
              {content}
            </Pressable>
          ) : (
            <View style={body}>{content}</View>
          )}
          {memos && (
            <MemosButton title={title} {...memos} style={{ position: 'absolute', top: 6, right: onMenu ? 44 : 4 }} />
          )}
          {onMenu && (
            <IconButton
              icon="ellipsis-horizontal"
              accessibilityLabel={`Actions for ${title}`}
              onPress={onMenu}
              size={44}
              style={{ position: 'absolute', top: 6, right: 4 }}
            />
          )}
          {!!footer && (
            <View style={{ paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.lg }}>{footer}</View>
          )}
        </View>
      </View>
    </Card>
  );
}

function MemosButton({
  title,
  count,
  onPress,
  style,
}: {
  title: string;
  count?: number;
  onPress: () => void;
  style: ViewStyle;
}) {
  const theme = useTheme();
  const color = count ? theme.colors.primary : theme.colors.mutedText;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Memos of ${title}, ${count || 'none'}`}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          height: 44,
          minWidth: 40,
          paddingHorizontal: 8,
          borderRadius: theme.radius.sm,
          backgroundColor: pressed ? theme.colors.surfaceActive : 'transparent',
        },
        style,
      ]}
    >
      <Ionicons name={count ? 'images' : 'images-outline'} size={19} color={color} />
      {!!count && (
        <Text variant="label" style={{ color }}>
          {count}
        </Text>
      )}
    </Pressable>
  );
}
