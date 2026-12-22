import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { DraftThumb } from './memo-add';
import { formatDuration } from './media-kinds';
import { KIND_ICON, KIND_LABEL } from './scopes';
import { cancelUpload, retryUpload, type MemoDraft, type UploadTask } from './upload-store';
import { mediaUrl, type Memo } from '@/api/memo-api';
import { IconButton } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

const SIZE = 88;
/** A note gets a wider tile, so a sentence fits. */
const NOTE_WIDTH = 176;

const useTileStyle = (wide = false) => {
  const theme = useTheme();
  return {
    width: wide ? NOTE_WIDTH : SIZE,
    height: SIZE,
    borderRadius: theme.radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surfaceAlt,
    overflow: 'hidden' as const,
  };
};

export const NoteText = ({ text }: { text: string }) => (
  <Text variant="caption" numberOfLines={4} style={{ padding: 8 }}>
    {text}
  </Text>
);

/** One saved memo. */
export function MemoTile({ memo, position, onOpen }: { memo: Memo; position: string; onOpen: () => void }) {
  const theme = useTheme();
  const tile = useTileStyle(memo.kind === 'NOTE');
  const thumb = mediaUrl(memo.thumb_url ?? (memo.kind === 'PHOTO' ? memo.file?.url : null));
  const duration = formatDuration(memo.file?.duration_sec);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[`Open ${KIND_LABEL[memo.kind].toLowerCase()} ${position}`, duration, memo.text]
        .filter(Boolean)
        .join(', ')}
      onPress={onOpen}
      style={({ pressed }) => [tile, pressed && { opacity: 0.7 }]}
    >
      {memo.kind === 'NOTE' ? (
        <NoteText text={memo.text} />
      ) : thumb ? (
        <Image source={{ uri: thumb }} style={{ flex: 1 }} transition={120} accessibilityLabel="" />
      ) : (
        <View style={styles.center}>
          <Ionicons name={KIND_ICON[memo.kind]} size={28} color={theme.colors.primary} />
        </View>
      )}
      {memo.kind !== 'NOTE' && memo.kind !== 'PHOTO' && (
        <View style={styles.badge}>
          <Ionicons name={memo.kind === 'VIDEO' ? 'play' : 'mic'} size={11} color="#FFFFFF" />
          {!!duration && (
            <Text variant="micro" numeric style={{ color: '#FFFFFF' }}>
              {duration}
            </Text>
          )}
        </View>
      )}
    </Pressable>
  );
}

/** An upload still going, or failed, in the place of the memo it will become. */
export function PendingTile({ task }: { task: UploadTask }) {
  const tile = useTileStyle();
  const failed = task.status === 'failed';
  const kind = KIND_LABEL[task.draft.kind];
  const percent = `${Math.round(task.progress * 100)}%`;
  return (
    <View style={tile}>
      <DraftThumb draft={task.draft} label={failed ? `${kind}, upload failed: ${task.error}` : `${kind}, uploading`} />
      <View style={styles.shade}>
        {failed ? (
          <View style={{ flexDirection: 'row' }}>
            <TileAction
              icon="refresh"
              label={`Retry upload of ${kind.toLowerCase()}`}
              onPress={() => retryUpload(task.id)}
            />
            <TileAction
              icon="close"
              label={`Discard ${kind.toLowerCase()}`}
              onPress={() => void cancelUpload(task.id)}
            />
          </View>
        ) : (
          <>
            <ActivityIndicator color="#FFFFFF" aria-hidden />
            <Text variant="micro" numeric style={{ color: '#FFFFFF' }}>
              {percent}
            </Text>
          </>
        )}
      </View>
    </View>
  );
}

/** A memo waiting for the record it belongs to to be saved. */
export function StagedTile({ draft, note, onRemove }: { draft?: MemoDraft; note?: string; onRemove: () => void }) {
  const tile = useTileStyle(!draft);
  const kind = draft ? KIND_LABEL[draft.kind] : 'Note';
  let content: ReactNode = <NoteText text={note ?? ''} />;
  if (draft) content = <DraftThumb draft={draft} label={`${kind}, uploads when you save`} />;
  return (
    <View style={tile}>
      {content}
      <IconButton
        icon="close-circle"
        size={36}
        accessibilityLabel={`Remove ${kind.toLowerCase()}`}
        onPress={onRemove}
        style={{ position: 'absolute', top: 0, right: 0 }}
      />
    </View>
  );
}

function TileAction({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.action}>
      <Ionicons name={icon} size={22} color="#FFFFFF" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  shade: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  action: { width: 42, height: 48, alignItems: 'center', justifyContent: 'center' },
});
