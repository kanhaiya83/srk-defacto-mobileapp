import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeOutUp, LinearTransition, SlideInUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { useTheme } from '@/theme';

/**
 * Toasts.
 *
 * Deliberately a tiny bespoke implementation rather than a dependency: the API
 * mirrors the web client's `sonner` calls one-for-one (`toast.success(title,
 * { description })`), so ported screens read identically, and it can be called
 * from the axios interceptor — outside React — via the module-level `toast`.
 */

type ToastVariant = 'success' | 'error' | 'info' | 'warning';

interface ToastOptions {
  description?: string;
  duration?: number;
}

interface ToastItem extends ToastOptions {
  id: number;
  title: string;
  variant: ToastVariant;
}

/**
 * Toasts live in a small store rather than in the provider, because a React
 * Native `Modal` is a window of its own: anything drawn by the root of the app
 * sits behind an open sheet. Each sheet therefore mounts its own viewport, and
 * only the front-most one draws.
 */
const useToastStore = create<{ items: ToastItem[]; viewports: number[] }>()(() => ({ items: [], viewports: [] }));

let counter = 0;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

const dismiss = (id: number) => {
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  useToastStore.setState((s) => ({ items: s.items.filter((item) => item.id !== id) }));
};

const push = (variant: ToastVariant) => (title: string, options?: ToastOptions) => {
  const id = ++counter;
  // Three at a time is the most that stays scannable; older ones drop off.
  useToastStore.setState((s) => ({ items: [...s.items.slice(-2), { ...options, id, title, variant }] }));
  AccessibilityInfo.announceForAccessibility(options?.description ? `${title}. ${options.description}` : title);
  if (Platform.OS !== 'web') {
    void Haptics.notificationAsync(
      variant === 'error'
        ? Haptics.NotificationFeedbackType.Error
        : variant === 'warning'
          ? Haptics.NotificationFeedbackType.Warning
          : Haptics.NotificationFeedbackType.Success
    );
  }
  timers.set(
    id,
    setTimeout(() => dismiss(id), options?.duration ?? (variant === 'error' ? 6000 : 3200))
  );
};

export const toast = {
  success: push('success'),
  error: push('error'),
  info: push('info'),
  warning: push('warning'),
  /** Bare call, matching `toast("…")`. */
  message: push('info'),
};

/** Draws the toasts. One in the app root, one in every open sheet. */
export function ToastViewport() {
  const items = useToastStore((s) => s.items);
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [viewportId] = useState(() => ++counter);
  const isFront = useToastStore((s) => s.viewports[s.viewports.length - 1] === viewportId);

  useEffect(() => {
    useToastStore.setState((s) => ({ viewports: [...s.viewports, viewportId] }));
    return () => useToastStore.setState((s) => ({ viewports: s.viewports.filter((v) => v !== viewportId) }));
  }, [viewportId]);

  const visuals = useMemo(
    () => ({
      success: { icon: 'checkmark-circle' as const, tint: theme.colors.success, soft: theme.colors.successSoft },
      error: { icon: 'alert-circle' as const, tint: theme.colors.danger, soft: theme.colors.dangerSoft },
      warning: { icon: 'warning' as const, tint: theme.colors.warning, soft: theme.colors.warningSoft },
      info: { icon: 'information-circle' as const, tint: theme.colors.info, soft: theme.colors.infoSoft },
    }),
    [theme]
  );

  if (!isFront) return null;

  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + 8, paddingHorizontal: theme.spacing.lg }]}>
      {items.map((item) => {
        const visual = visuals[item.variant];
        return (
          <Animated.View
            key={item.id}
            entering={SlideInUp.duration(200)}
            exiting={FadeOutUp.duration(160)}
            layout={LinearTransition.duration(160)}
          >
            <Pressable
              onPress={() => dismiss(item.id)}
              accessibilityRole="alert"
              accessibilityLabel={`${item.title}${item.description ? `. ${item.description}` : ''}`}
              style={[
                styles.toast,
                theme.shadow(2),
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radius.lg,
                  padding: theme.spacing.md,
                  gap: theme.spacing.md,
                },
              ]}
            >
              <View style={[styles.iconWrap, { backgroundColor: visual.soft }]}>
                <Ionicons name={visual.icon} size={18} color={visual.tint} />
              </View>
              <View style={styles.body}>
                <Text style={[theme.typography.bodyStrong, { color: theme.colors.text }]} numberOfLines={2}>
                  {item.title}
                </Text>
                {!!item.description && (
                  <Text style={[theme.typography.caption, { color: theme.colors.mutedText }]} numberOfLines={3}>
                    {item.description}
                  </Text>
                )}
              </View>
            </Pressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <ToastViewport />
    </>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, right: 0, zIndex: 999, gap: 8 },
  toast: { flexDirection: 'row', alignItems: 'flex-start', borderWidth: StyleSheet.hairlineWidth },
  iconWrap: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 2 },
});
