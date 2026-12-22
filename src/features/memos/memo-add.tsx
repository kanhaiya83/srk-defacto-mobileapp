import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, View } from 'react-native';

import { AudioCapture } from './capture-audio';
import { CameraCapture } from './capture-camera';
import { pickAudioFiles } from './files';
import { formatBytes, formatDuration, type PickedFile } from './media-kinds';
import { AudioPlayer, VideoPlayer } from './media-player';
import { draftsFrom } from './prepare-media';
import { KIND_ICON, KIND_LABEL } from './scopes';
import { draftPreview, releaseDraft, type MemoDraft } from './upload-store';
import { useMemoConfig } from '@/api/memo-api';
import { Button, IconButton } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Callout } from '@/components/ui/misc';
import { SheetBody, SheetPanel } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { useCameraOnly } from '@/hooks/use-permissions';
import { useTheme } from '@/theme';

type Step =
  | { at: 'menu' | 'audio' | 'preparing' | 'note' }
  | { at: 'camera'; mode: 'photo' | 'video' }
  | { at: 'review'; drafts: MemoDraft[]; retake?: Step };

/**
 * "Add memo": take a photo, record a video or voice note, pick from the phone,
 * or write a note. Whatever is captured is shown once more, with room for a
 * caption, before it is saved.
 *
 * All of it happens in one modal whose contents change.
 */
export function AddMemoButton({
  label = 'Add memo',
  targetLabel,
  allowMedia,
  onDrafts,
  onNote,
}: {
  label?: string;
  /** What the memo is for, e.g. "Bold · Lot #14". */
  targetLabel: string;
  allowMedia: boolean;
  onDrafts: (drafts: MemoDraft[]) => void;
  /** Rejects when the note could not be saved, after saying why. */
  onNote: (text: string) => Promise<void> | void;
}) {
  const { data: config } = useMemoConfig();
  const [step, setStep] = useState<Step | null>(null);
  const mediaOn = allowMedia && config?.enabled !== false;
  const close = () => setStep(null);

  const pick = async (choose: () => Promise<PickedFile[]>) => {
    setStep({ at: 'preparing' });
    try {
      const files = await choose();
      const { drafts, problems } = await draftsFrom(files, config);
      problems.forEach((problem) => toast.error(problem));
      setStep(drafts.length > 0 ? { at: 'review', drafts } : files.length > 0 ? { at: 'menu' } : null);
    } catch {
      toast.error('Those files could not be opened');
      setStep({ at: 'menu' });
    }
  };

  return (
    <>
      <Button
        label={label}
        accessibilityLabel={`${label} for ${targetLabel}`}
        icon="add"
        size="sm"
        variant="outline"
        onPress={() => setStep({ at: 'menu' })}
      />
      <Modal visible={step !== null} transparent animationType="none" statusBarTranslucent onRequestClose={close}>
        {step?.at === 'menu' && (
          <SheetPanel title="Add memo" subtitle={targetLabel} onClose={close}>
            <Menu
              mediaOn={mediaOn}
              storageOff={config?.enabled === false}
              maxVideoSeconds={config?.max_video_seconds}
              onStep={setStep}
              onPick={(choose) => void pick(choose)}
            />
          </SheetPanel>
        )}
        {step?.at === 'camera' && (
          <CameraCapture
            mode={step.mode}
            maxSeconds={config?.max_video_seconds ?? 180}
            onClose={close}
            onCaptured={(draft) => setStep({ at: 'review', drafts: [draft], retake: step })}
          />
        )}
        {step?.at === 'audio' && (
          <SheetPanel title="Record voice note" subtitle={targetLabel} onClose={close}>
            <AudioCapture
              maxSeconds={config?.max_audio_seconds ?? 600}
              onRecorded={(draft) => setStep({ at: 'review', drafts: [draft], retake: step })}
            />
          </SheetPanel>
        )}
        {step?.at === 'preparing' && (
          <SheetPanel title="Preparing…" subtitle={targetLabel} onClose={close}>
            <View accessibilityLiveRegion="polite" style={{ padding: 32, gap: 12, alignItems: 'center' }}>
              <ActivityIndicator />
              <Text tone="muted">Getting your files ready</Text>
            </View>
          </SheetPanel>
        )}
        {step?.at === 'review' && (
          <Review
            initial={step.drafts}
            targetLabel={targetLabel}
            onCancel={close}
            onRetake={step.retake ? () => setStep(step.retake!) : undefined}
            onSave={(drafts) => {
              close();
              onDrafts(drafts);
            }}
          />
        )}
        {step?.at === 'note' && <NoteForm targetLabel={targetLabel} onClose={close} onSave={onNote} />}
      </Modal>
    </>
  );
}

const pickFromGallery = async (): Promise<PickedFile[]> => {
  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: true,
    quality: 1,
    // iPhones otherwise hand over HEVC, which many computers cannot play.
    videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720,
  });
  return fromPicker(picked);
};

/** A browser cannot record inside the app, so there the phone's own camera app does it. */
const recordWithCameraApp = async () =>
  fromPicker(await ImagePicker.launchCameraAsync({ mediaTypes: ['videos'], quality: 1 }));

const fromPicker = (picked: ImagePicker.ImagePickerResult): PickedFile[] =>
  (picked.assets ?? []).map((asset) => ({
    uri: asset.uri,
    name: asset.fileName ?? asset.uri.split('/').pop() ?? 'File',
    type: asset.mimeType ?? asset.type,
    durationSec: asset.duration ? asset.duration / 1000 : null,
    width: asset.width || null,
    height: asset.height || null,
  }));

function Menu({
  mediaOn,
  storageOff,
  maxVideoSeconds,
  onStep,
  onPick,
}: {
  mediaOn: boolean;
  storageOff: boolean;
  maxVideoSeconds?: number;
  onStep: (step: Step) => void;
  onPick: (choose: () => Promise<PickedFile[]>) => void;
}) {
  const theme = useTheme();
  const cameraOnly = useCameraOnly();
  const inBrowser = Platform.OS === 'web';

  const options: { icon: keyof typeof Ionicons.glyphMap; label: string; hint?: string; onPress: () => void }[] = [];
  if (mediaOn) {
    options.push({
      icon: 'camera-outline',
      label: 'Take photo',
      onPress: () => onStep({ at: 'camera', mode: 'photo' }),
    });
    if (!inBrowser || !cameraOnly) {
      options.push({
        icon: 'videocam-outline',
        label: 'Record video',
        hint: maxVideoSeconds ? `Up to ${formatDuration(maxVideoSeconds)}` : undefined,
        onPress: () => (inBrowser ? onPick(recordWithCameraApp) : onStep({ at: 'camera', mode: 'video' })),
      });
    }
    options.push({ icon: 'mic-outline', label: 'Record voice note', onPress: () => onStep({ at: 'audio' }) });
    if (!cameraOnly) {
      options.push(
        { icon: 'images-outline', label: 'Choose photos or videos', onPress: () => onPick(pickFromGallery) },
        { icon: 'musical-notes-outline', label: 'Choose an audio file', onPress: () => onPick(pickAudioFiles) }
      );
    }
  }
  options.push({ icon: 'document-text-outline', label: 'Write a note', onPress: () => onStep({ at: 'note' }) });

  return (
    <View style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.sm }}>
      {cameraOnly && mediaOn && (
        <Callout
          icon="lock-closed-outline"
          title="Live photos and videos only"
          description="Your role cannot add files that are already on the phone."
        />
      )}
      {storageOff && (
        <Callout
          title="Photos, videos and voice notes are off"
          description="The server has nowhere to store them yet. Notes still work."
        />
      )}
      {options.map((option) => (
        <Pressable
          key={option.label}
          accessibilityRole="button"
          accessibilityLabel={option.label}
          accessibilityHint={option.hint}
          onPress={option.onPress}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.md,
            minHeight: 52,
            paddingHorizontal: theme.spacing.md,
            borderRadius: theme.radius.md,
            backgroundColor: pressed ? theme.colors.surfaceActive : theme.colors.surfaceAlt,
          })}
        >
          <Ionicons name={option.icon} size={22} color={theme.colors.primary} />
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            {option.label}
          </Text>
          {!!option.hint && (
            <Text variant="caption" tone="muted">
              {option.hint}
            </Text>
          )}
        </Pressable>
      ))}
    </View>
  );
}

function Review({
  initial,
  targetLabel,
  onCancel,
  onRetake,
  onSave,
}: {
  initial: MemoDraft[];
  targetLabel: string;
  onCancel: () => void;
  onRetake?: () => void;
  onSave: (drafts: MemoDraft[]) => void;
}) {
  const theme = useTheme();
  const [items, setItems] = useState(initial);
  const [caption, setCaption] = useState('');
  const single = items.length === 1 ? items[0] : null;

  const discard = (then: () => void) => {
    items.forEach(releaseDraft);
    then();
  };

  return (
    <SheetPanel
      title={single ? 'Save memo' : `Save ${items.length} memos`}
      subtitle={targetLabel}
      onClose={() => discard(onCancel)}
      footer={
        <>
          <Button
            label={onRetake ? 'Retake' : 'Cancel'}
            icon={onRetake ? 'refresh' : undefined}
            variant="outline"
            style={{ flex: 1 }}
            onPress={() => discard(onRetake ?? onCancel)}
          />
          <Button
            label={single ? 'Save' : `Save ${items.length}`}
            style={{ flex: 1 }}
            onPress={() => onSave(items.map((draft) => ({ ...draft, text: caption.trim() || undefined })))}
          />
        </>
      }
    >
      <SheetBody>
        {single ? (
          <SinglePreview draft={single} />
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
            {items.map((draft, index) => (
              <View
                key={draft.uri}
                style={{
                  width: '31%',
                  aspectRatio: 1,
                  borderRadius: theme.radius.md,
                  overflow: 'hidden',
                  backgroundColor: theme.colors.surfaceAlt,
                }}
              >
                <DraftThumb draft={draft} label={`${KIND_LABEL[draft.kind]} ${index + 1} of ${items.length}`} />
                <IconButton
                  icon="close-circle"
                  size={40}
                  accessibilityLabel={`Remove ${KIND_LABEL[draft.kind].toLowerCase()} ${index + 1}`}
                  onPress={() => {
                    releaseDraft(draft);
                    setItems((all) => all.filter((other) => other !== draft));
                  }}
                  style={{ position: 'absolute', top: 0, right: 0 }}
                />
              </View>
            ))}
          </View>
        )}
        {single && (
          <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>
            {[KIND_LABEL[single.kind], formatDuration(single.durationSec), formatBytes(single.size)]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        )}
        <Field
          label={single ? 'Caption' : 'Caption for all'}
          hint="Optional. For example colour, moisture, impurities."
        >
          <Input value={caption} onChangeText={setCaption} multiline maxLength={2000} />
        </Field>
        <Text variant="caption" tone="muted">
          It uploads in the background, so you can keep working.
        </Text>
      </SheetBody>
    </SheetPanel>
  );
}

function SinglePreview({ draft }: { draft: MemoDraft }) {
  if (draft.kind === 'AUDIO') return <AudioPlayer uri={draft.uri} durationSec={draft.durationSec} />;
  if (draft.kind === 'VIDEO') return <VideoPlayer uri={draft.uri} style={{ height: 280 }} />;
  return (
    <Image
      source={{ uri: draft.uri }}
      contentFit="contain"
      style={{ height: 280 }}
      accessible
      accessibilityLabel="The photo you are about to save"
    />
  );
}

export function DraftThumb({ draft, label }: { draft: MemoDraft; label: string }) {
  const theme = useTheme();
  const preview = draftPreview(draft);
  return preview ? (
    <Image source={{ uri: preview }} style={{ flex: 1 }} accessible accessibilityLabel={label} />
  ) : (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={KIND_ICON[draft.kind]} size={26} color={theme.colors.mutedText} />
    </View>
  );
}

function NoteForm({
  targetLabel,
  onClose,
  onSave,
}: {
  targetLabel: string;
  onClose: () => void;
  onSave: (text: string) => Promise<void> | void;
}) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(text.trim());
      onClose();
    } catch {
      // Whoever saves it has already said why; keep what was written.
      setSaving(false);
    }
  };

  return (
    <SheetPanel
      title="Write a note"
      subtitle={targetLabel}
      onClose={onClose}
      footer={
        <>
          <Button label="Cancel" variant="outline" style={{ flex: 1 }} onPress={onClose} />
          <Button
            label="Save note"
            style={{ flex: 1 }}
            disabled={!text.trim()}
            loading={saving}
            onPress={() => void save()}
          />
        </>
      }
    >
      <SheetBody>
        <Field label="Note" hint={`${text.length} of 2000`}>
          <Input
            value={text}
            onChangeText={setText}
            multiline
            autoFocus
            maxLength={2000}
            placeholder="What should whoever uses this stock next know?"
          />
        </Field>
      </SheetBody>
    </SheetPanel>
  );
}
