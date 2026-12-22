import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DraftThumb } from './memo-add';
import { KIND_LABEL } from './scopes';
import {
  cancelUpload,
  dismissUpload,
  isUploading,
  retryUpload,
  setUploadQueryClient,
  useMemoUploads,
  type UploadTask,
} from './upload-store';
import { IconButton } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

const statusOf = (task: UploadTask) =>
  ({
    failed: task.error ?? 'Upload failed',
    done: 'Done',
    queued: 'Waiting',
    uploading: `${Math.round(task.progress * 100)}%`,
  })[task.status];

/**
 * Upload progress. It takes its own space under the screen, so it never covers
 * a form's buttons, and is not there at all when nothing is uploading.
 */
export function UploadTray() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const tasks = useMemoUploads((s) => s.tasks);
  const [expanded, setExpanded] = useState(false);
  const busy = isUploading(tasks);

  useEffect(() => setUploadQueryClient(queryClient), [queryClient]);

  useEffect(() => {
    // Closing the page would cut the uploads off.
    if (Platform.OS !== 'web' || !busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy]);

  if (tasks.length === 0) return null;

  const failed = tasks.filter((task) => task.status === 'failed').length;
  const active = tasks.filter((task) => task.status === 'queued' || task.status === 'uploading');
  const progress = active.length ? active.reduce((sum, task) => sum + task.progress, 0) / active.length : 1;
  const summary = busy
    ? `Uploading ${plural(active.length, 'memo')}`
    : failed
      ? `${plural(failed, 'upload')} failed`
      : 'Memos uploaded';

  return (
    <View
      style={{
        backgroundColor: theme.colors.surface,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.colors.border,
        paddingBottom: insets.bottom,
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={summary}
        aria-expanded={expanded}
        onPress={() => setExpanded((open) => !open)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          minHeight: 48,
          paddingHorizontal: theme.spacing.lg,
        }}
      >
        {busy ? (
          <ActivityIndicator size="small" color={theme.colors.primary} aria-hidden />
        ) : (
          <Ionicons
            name={failed ? 'alert-circle' : 'checkmark-circle'}
            size={20}
            color={failed ? theme.colors.danger : theme.colors.success}
          />
        )}
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="label" accessibilityLiveRegion="polite">
            {summary}
          </Text>
          {busy && (
            <View style={{ height: 3, borderRadius: 2, backgroundColor: theme.colors.surfaceActive }}>
              <View
                style={{
                  height: 3,
                  borderRadius: 2,
                  width: `${Math.round(progress * 100)}%`,
                  backgroundColor: theme.colors.primary,
                }}
              />
            </View>
          )}
        </View>
        <Ionicons name={expanded ? 'chevron-down' : 'chevron-up'} size={18} color={theme.colors.mutedText} />
      </Pressable>

      {expanded && (
        <ScrollView style={{ maxHeight: 240 }} contentContainerStyle={{ paddingHorizontal: theme.spacing.lg }}>
          {tasks.map((task) => (
            <View
              key={task.id}
              style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md, paddingVertical: 6 }}
            >
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: theme.radius.sm,
                  overflow: 'hidden',
                  backgroundColor: theme.colors.surfaceAlt,
                }}
              >
                <DraftThumb draft={task.draft} label={KIND_LABEL[task.draft.kind]} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="label" numberOfLines={1}>
                  {task.target.label}
                </Text>
                <Text variant="caption" tone={task.status === 'failed' ? 'danger' : 'muted'} numberOfLines={2}>
                  {statusOf(task)}
                </Text>
              </View>
              {task.status === 'failed' && (
                <>
                  <IconButton
                    icon="refresh"
                    size={44}
                    accessibilityLabel={`Retry ${task.target.label}`}
                    onPress={() => retryUpload(task.id)}
                  />
                  <IconButton
                    icon="close"
                    size={44}
                    accessibilityLabel={`Discard ${task.target.label}`}
                    onPress={() => void cancelUpload(task.id)}
                  />
                </>
              )}
              {task.status === 'done' && (
                <IconButton
                  icon="close"
                  size={44}
                  accessibilityLabel={`Dismiss ${task.target.label}`}
                  onPress={() => dismissUpload(task.id)}
                />
              )}
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}
