import { Ionicons } from '@expo/vector-icons';
import { CameraView, useCameraPermissions, useMicrophonePermissions, type CameraType } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { fileInfo } from './files';
import { formatDuration, typeOfFile } from './media-kinds';
import { photoDraft, videoDraft } from './prepare-media';
import type { MemoDraft } from './upload-store';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { ToastViewport, toast } from '@/components/ui/toast';

/** About 15 MB a minute at 720p, still clear enough to judge grain. */
const VIDEO_BITS_PER_SECOND = 2_000_000;

/** A browser calls the camera ready slightly before its first frame, so a quick tap has to wait for one. */
async function takePicture(camera: CameraView | null) {
  for (let tries = 0; ; tries++) {
    try {
      return await camera?.takePictureAsync({ quality: 0.92 });
    } catch (error) {
      if (Platform.OS !== 'web' || tries >= 10) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
}

const WHITE = '#FFFFFF';
const RECORDING = '#DC2626';

/**
 * The phone's camera inside the app, for a photo or a video.
 *
 * Nothing here can open the gallery, so what it makes is always live: that is
 * what roles limited to live capture need.
 */
export function CameraCapture({
  mode,
  maxSeconds,
  onClose,
  onCaptured,
}: {
  mode: 'photo' | 'video';
  maxSeconds: number;
  onClose: () => void;
  onCaptured: (draft: MemoDraft) => void;
}) {
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const [cameraAccess, askCamera] = useCameraPermissions();
  const [micAccess, askMic] = useMicrophonePermissions();
  const [facing, setFacing] = useState<CameraType>('back');
  const [torch, setTorch] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const closed = useRef(false);

  const video = mode === 'video';
  const recording = startedAt !== null;
  const known = cameraAccess && (!video || micAccess);
  const granted = cameraAccess?.granted && (!video || micAccess?.granted);
  const blocked = cameraAccess?.canAskAgain === false || (video && micAccess?.canAskAgain === false);

  const ask = async () => {
    const answer = await askCamera();
    if (answer.granted && video) await askMic();
  };

  // Ask once on opening; after a refusal the screen explains and offers again.
  const asked = useRef(false);
  useEffect(() => {
    if (!known || granted || blocked || asked.current) return;
    asked.current = true;
    void ask();
  });

  useEffect(() => {
    if (startedAt === null) return;
    const timer = setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 250);
    return () => clearInterval(timer);
  }, [startedAt]);

  useEffect(
    () => () => {
      closed.current = true;
    },
    []
  );

  const takePhoto = async () => {
    setBusy(true);
    try {
      const shot = await takePicture(camera.current);
      if (!shot) throw new Error();
      const draft = await photoDraft(shot.uri, 'LIVE');
      if (!closed.current) onCaptured(draft);
    } catch {
      setBusy(false);
      toast.error('The photo could not be taken', { description: 'Try again.' });
    }
  };

  const record = async () => {
    const began = Date.now();
    setElapsed(0);
    setStartedAt(began);
    try {
      // iOS applies the bit rate only when it is told the codec, and H.264 plays everywhere.
      const clip = await camera.current?.recordAsync({
        maxDuration: maxSeconds,
        ...(Platform.OS === 'ios' ? { codec: 'avc1' as const } : {}),
      });
      if (closed.current) return;
      setStartedAt(null);
      if (!clip) throw new Error();
      setBusy(true);
      const { size, type } = await fileInfo(clip.uri);
      const name = clip.uri.split('/').pop() ?? '';
      const file = { uri: clip.uri, name, durationSec: Math.min(maxSeconds, (Date.now() - began) / 1000) };
      const draft = await videoDraft(file, { size, contentType: typeOfFile({ name, type }) || 'video/mp4' }, 'LIVE');
      if (!closed.current) onCaptured(draft);
    } catch {
      setStartedAt(null);
      setBusy(false);
      toast.error('The video could not be recorded', { description: 'Try again.' });
    }
  };

  const press = () => {
    if (!video) return void takePhoto();
    if (recording) camera.current?.stopRecording();
    else void record();
  };

  const remaining = Math.ceil(maxSeconds - elapsed);
  const shutter = video ? (recording ? 'Stop recording' : 'Start recording') : 'Take photo';

  return (
    <View role="dialog" aria-label={video ? 'Record video' : 'Take photo'} accessibilityViewIsModal style={styles.root}>
      {granted && (
        <CameraView
          ref={camera}
          style={StyleSheet.absoluteFill}
          facing={facing}
          mode={video ? 'video' : 'picture'}
          enableTorch={torch && facing === 'back'}
          mirror
          videoQuality="720p"
          videoBitrate={VIDEO_BITS_PER_SECOND}
          onCameraReady={() => setReady(true)}
          onMountError={() => setFailed(true)}
        />
      )}

      <View style={[styles.top, { paddingTop: insets.top + 8 }]}>
        <CameraButton icon="close" label="Close" onPress={onClose} disabled={recording} />
        {video && granted && (
          <View style={[styles.pill, recording && { backgroundColor: RECORDING }]}>
            <Text variant="label" numeric style={{ color: WHITE }}>
              {recording ? formatDuration(elapsed) : `Up to ${formatDuration(maxSeconds)}`}
            </Text>
          </View>
        )}
        {granted && facing === 'back' && Platform.OS !== 'web' ? (
          <CameraButton
            icon={torch ? 'flash' : 'flash-off'}
            label="Light"
            pressed={torch}
            onPress={() => setTorch((on) => !on)}
          />
        ) : (
          <View style={styles.button} />
        )}
      </View>

      <View style={styles.middle}>
        {known && (!granted || failed) ? (
          <View accessibilityRole="alert" style={styles.message}>
            <Text style={{ color: WHITE, textAlign: 'center' }}>
              {failed
                ? 'The camera could not be opened. Close any other app that is using it and try again.'
                : `Allow Defacto to use the camera${video ? ' and microphone' : ''} to ${
                    video ? 'record a video' : 'take a photo'
                  }.`}
            </Text>
            {!failed && (
              <Button
                label={blocked && Platform.OS !== 'web' ? 'Open settings' : 'Allow'}
                style={{ alignSelf: 'center' }}
                onPress={() => (blocked && Platform.OS !== 'web' ? void Linking.openSettings() : void ask())}
              />
            )}
          </View>
        ) : (
          (!ready || busy) && <ActivityIndicator size="large" color={WHITE} accessibilityLabel="Loading" />
        )}
      </View>

      {recording && remaining <= 15 && (
        <View style={[styles.pill, { alignSelf: 'center' }]} accessibilityLiveRegion="polite">
          <Text variant="label" numeric style={{ color: WHITE }}>
            Stops in {Math.max(0, remaining)} s
          </Text>
        </View>
      )}

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.button} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={shutter}
          aria-disabled={!ready || busy}
          disabled={!ready || busy}
          onPress={press}
          style={({ pressed }) => [styles.shutter, { opacity: !ready || busy ? 0.4 : pressed ? 0.7 : 1 }]}
        >
          <View
            style={recording ? styles.stop : [styles.shutterCore, { backgroundColor: video ? RECORDING : WHITE }]}
          />
        </Pressable>
        <CameraButton
          icon="camera-reverse-outline"
          label="Switch camera"
          disabled={!ready || busy || recording}
          onPress={() => setFacing((side) => (side === 'back' ? 'front' : 'back'))}
        />
      </View>
      <ToastViewport />
    </View>
  );
}

function CameraButton({
  icon,
  label,
  onPress,
  disabled,
  pressed,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** For a button that stays on. */
  pressed?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole={pressed === undefined ? 'button' : 'switch'}
      accessibilityLabel={label}
      aria-checked={pressed}
      aria-disabled={disabled}
      disabled={disabled}
      onPress={onPress}
      style={[styles.button, styles.buttonShade, disabled && { opacity: 0.4 }]}
    >
      <Ionicons name={icon} size={24} color={WHITE} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  middle: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  message: { gap: 16, padding: 20, borderRadius: 16, backgroundColor: 'rgba(0, 0, 0, 0.75)' },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 28,
    paddingTop: 16,
  },
  pill: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999, backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  button: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  buttonShade: { backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  shutter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 4,
    borderColor: WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterCore: { width: 58, height: 58, borderRadius: 29 },
  stop: { width: 28, height: 28, borderRadius: 6, backgroundColor: RECORDING },
});
