import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { shareFile } from './files';
import { AudioPlayer, VideoPlayer } from './media-player';
import { KIND_LABEL } from './scopes';
import { mediaUrl, useDeleteMemo, useUpdateMemoText, type Memo } from '@/api/memo-api';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { ConfirmSheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { ToastViewport, toast } from '@/components/ui/toast';
import { toastApiError } from '@/lib/api-error';
import { formatDateTime } from '@/lib/format';
import { useTheme } from '@/theme';

const WHITE = '#FFFFFF';
const SOFT = 'rgba(255, 255, 255, 0.75)';

/** Full-screen viewer: swipe, or use the arrows, to move between memos. */
export function MemoLightbox({
  memos,
  index,
  onIndexChange,
  context,
}: {
  memos: Memo[];
  /** Null when closed. */
  index: number | null;
  onIndexChange: (index: number | null) => void;
  /** Shown at the top, e.g. "Bold · Lot #14". */
  context: string;
}) {
  const memo = index === null ? undefined : memos[index];
  return (
    <Modal
      visible={memo !== undefined}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => onIndexChange(null)}
    >
      {memo && <Viewer memos={memos} index={index!} memo={memo} onIndexChange={onIndexChange} context={context} />}
    </Modal>
  );
}

function Viewer({
  memos,
  index,
  memo,
  onIndexChange,
  context,
}: {
  memos: Memo[];
  index: number;
  memo: Memo;
  onIndexChange: (index: number | null) => void;
  context: string;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const list = useRef<FlatList<Memo>>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [sharing, setSharing] = useState(false);
  const updateText = useUpdateMemoText();
  const remove = useDeleteMemo();

  const kind = KIND_LABEL[memo.kind];
  const note = memo.kind === 'NOTE';

  // The list keeps its own place while swiping; this moves it for the arrows, a delete or a turned phone.
  useEffect(() => {
    list.current?.scrollToOffset({ offset: index * width, animated: false });
  }, [index, width]);

  const settle = (offset: number) => {
    const page = Math.round(offset / width);
    if (Math.abs(offset - page * width) < 2 && page !== index && page < memos.length) onIndexChange(page);
  };

  const saveText = async () => {
    try {
      await updateText.mutateAsync({ id: memo._id, text: editing ?? '' });
      setEditing(null);
      toast.success(note ? 'Note updated' : 'Caption updated');
    } catch (error) {
      toastApiError(error, 'Could not save');
    }
  };

  const confirmDelete = async () => {
    try {
      await remove.mutateAsync(memo._id);
      setConfirming(false);
      toast.success(`${kind} deleted`);
      onIndexChange(memos.length <= 1 ? null : Math.min(index, memos.length - 2));
    } catch (error) {
      toastApiError(error, 'Could not delete');
    }
  };

  const share = async () => {
    const url = mediaUrl(memo.file?.download_url);
    if (!url || !memo.file) return;
    setSharing(true);
    try {
      const extension = memo.file.content_type.split('/')[1].replace('jpeg', 'jpg').replace('quicktime', 'mov');
      await shareFile(url, `${memo.kind.toLowerCase()}-${memo._id}.${extension}`, memo.file.content_type);
    } catch {
      toast.error('The file could not be downloaded');
    } finally {
      setSharing(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'web' ? undefined : 'padding'}
      role="dialog"
      aria-label={`${kind}, ${context}`}
      accessibilityViewIsModal
      style={{ flex: 1, backgroundColor: '#000000', paddingTop: insets.top, paddingBottom: insets.bottom }}
    >
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" numberOfLines={1} style={{ color: WHITE }}>
            {context}
          </Text>
          <Text variant="caption" style={{ color: SOFT }} accessibilityLiveRegion="polite">
            {kind} {index + 1} of {memos.length}
          </Text>
        </View>
        {!!memo.file?.download_url && (
          <ViewerButton
            icon={Platform.OS === 'web' ? 'download-outline' : 'share-outline'}
            label={Platform.OS === 'web' ? 'Download' : 'Share or save'}
            disabled={sharing}
            onPress={() => void share()}
          />
        )}
        {memo.can_delete && (
          <>
            <ViewerButton
              icon="create-outline"
              label={note ? 'Edit note' : 'Edit caption'}
              onPress={() => setEditing(memo.text ?? '')}
            />
            <ViewerButton icon="trash-outline" label="Delete" onPress={() => setConfirming(true)} />
          </>
        )}
        <ViewerButton icon="close" label="Close" onPress={() => onIndexChange(null)} />
      </View>

      <View style={{ flex: 1 }}>
        <FlatList
          ref={list}
          data={memos}
          horizontal
          pagingEnabled
          scrollEnabled={editing === null}
          showsHorizontalScrollIndicator={false}
          keyExtractor={(item) => item._id}
          initialScrollIndex={index}
          getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
          onMomentumScrollEnd={({ nativeEvent }) => settle(nativeEvent.contentOffset.x)}
          {...(Platform.OS === 'web'
            ? {
                // Browsers do not say when a swipe has ended, only where it is.
                onScroll: ({ nativeEvent }) => settle(nativeEvent.contentOffset.x),
                scrollEventThrottle: 16,
                tabIndex: 0,
              }
            : {})}
          renderItem={({ item, index: i }) => (
            // Only the page in view is loaded, so moving on stops what was playing.
            <View style={{ width, justifyContent: 'center' }} aria-hidden={i !== index}>
              {Math.abs(i - index) <= 1 && <Page memo={item} active={i === index} />}
            </View>
          )}
        />
        {index > 0 && (
          <View style={[styles.arrow, { left: 8 }]}>
            <ViewerButton icon="chevron-back" label="Previous" onPress={() => onIndexChange(index - 1)} />
          </View>
        )}
        {index < memos.length - 1 && (
          <View style={[styles.arrow, { right: 8 }]}>
            <ViewerButton icon="chevron-forward" label="Next" onPress={() => onIndexChange(index + 1)} />
          </View>
        )}
      </View>

      {editing === null ? (
        <View style={styles.footer}>
          {!note && !!memo.text && <Text style={{ color: WHITE }}>{memo.text}</Text>}
          <Text variant="caption" style={{ color: SOFT }}>
            {memo.created_by_name || 'Someone'} · {formatDateTime(memo.createdAt)}
          </Text>
        </View>
      ) : (
        <View style={[styles.editor, { backgroundColor: theme.colors.surface }]}>
          <Field label={note ? 'Note' : 'Caption'}>
            <Input value={editing} onChangeText={setEditing} multiline maxLength={2000} autoFocus />
          </Field>
          <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
            <Button label="Cancel" variant="outline" style={{ flex: 1 }} onPress={() => setEditing(null)} />
            <Button
              label="Save"
              style={{ flex: 1 }}
              disabled={note && !editing.trim()}
              loading={updateText.isPending}
              onPress={() => void saveText()}
            />
          </View>
        </View>
      )}

      <ConfirmSheet
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => void confirmDelete()}
        loading={remove.isPending}
        title={`Delete this ${kind.toLowerCase()}?`}
        description="It will disappear for everyone, wherever this stock is used."
      />
      <ToastViewport />
    </KeyboardAvoidingView>
  );
}

function Page({ memo, active }: { memo: Memo; active: boolean }) {
  const theme = useTheme();
  const uri = mediaUrl(memo.file?.url);
  if (memo.kind === 'NOTE') {
    return (
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 60 }}>
        <Text style={{ color: WHITE, fontSize: 18, lineHeight: 27 }} selectable>
          {memo.text}
        </Text>
      </ScrollView>
    );
  }
  if (!uri) return null;
  if (memo.kind === 'PHOTO') {
    return (
      <Image
        source={{ uri }}
        contentFit="contain"
        style={{ flex: 1 }}
        accessible
        accessibilityLabel={memo.text || 'Photo'}
      />
    );
  }
  if (!active) return null;
  if (memo.kind === 'VIDEO') return <VideoPlayer uri={uri} style={{ flex: 1 }} />;
  return (
    <View
      style={{
        marginHorizontal: 24,
        padding: 24,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.colors.surface,
      }}
    >
      <AudioPlayer uri={uri} durationSec={memo.file?.duration_sec} />
    </View>
  );
}

function ViewerButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, { opacity: disabled ? 0.4 : pressed ? 0.6 : 1 }]}
    >
      <Ionicons name={icon} size={23} color={WHITE} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 16, paddingRight: 4, paddingVertical: 6 },
  arrow: { position: 'absolute', top: '50%', marginTop: -22 },
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  footer: { gap: 4, paddingHorizontal: 16, paddingVertical: 12 },
  editor: { gap: 12, padding: 16 },
});
