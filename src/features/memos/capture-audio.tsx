import { Ionicons } from '@expo/vector-icons';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type RecordingOptions,
} from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';

import { fileInfo } from './files';
import { formatDuration, typeOfFile } from './media-kinds';
import type { MemoDraft } from './upload-store';
import { Button } from '@/components/ui/button';
import { Callout } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

/** One voice needs neither stereo nor a high bit rate, and smaller files send sooner. */
const VOICE: RecordingOptions = { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1, bitRate: 96_000 };

/** Records a voice note: tap to start, tap to stop. */
export function AudioCapture({
  maxSeconds,
  onRecorded,
}: {
  maxSeconds: number;
  onRecorded: (draft: MemoDraft) => void;
}) {
  const theme = useTheme();
  const recorder = useAudioRecorder(VOICE);
  const [phase, setPhase] = useState<'idle' | 'recording' | 'saving'>('idle');
  const [problem, setProblem] = useState<'denied' | 'failed' | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const stopping = useRef(false);

  const start = async () => {
    setProblem(null);
    try {
      const access = await requestRecordingPermissionsAsync();
      if (!access.granted) return setProblem('denied');
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      stopping.current = false;
      setElapsed(0);
      setStartedAt(Date.now());
      setPhase('recording');
    } catch {
      setProblem('failed');
    }
  };

  const stop = useCallback(async () => {
    if (stopping.current) return;
    stopping.current = true;
    setPhase('saving');
    try {
      await recorder.stop();
      // Left on, an iPhone would play everything through its earpiece.
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      const uri = recorder.uri;
      if (!uri) throw new Error();
      const { size, type } = await fileInfo(uri);
      onRecorded({
        kind: 'AUDIO',
        capture: 'LIVE',
        uri,
        size,
        contentType: Platform.OS === 'web' ? typeOfFile({ name: uri, type }) : 'audio/mp4',
        durationSec: Math.min(maxSeconds, (Date.now() - startedAt) / 1000),
      });
    } catch {
      setPhase('idle');
      setProblem('failed');
    }
  }, [recorder, maxSeconds, startedAt, onRecorded]);

  useEffect(() => {
    if (phase !== 'recording') return;
    const timer = setInterval(() => {
      const seconds = (Date.now() - startedAt) / 1000;
      setElapsed(seconds);
      if (seconds >= maxSeconds) void stop();
    }, 250);
    return () => clearInterval(timer);
  }, [phase, startedAt, maxSeconds, stop]);

  const recording = phase === 'recording';

  return (
    <View style={{ padding: theme.spacing.lg, gap: theme.spacing.lg, alignItems: 'center' }}>
      <Text variant="display" numeric>
        {formatDuration(elapsed)}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
        aria-disabled={phase === 'saving'}
        disabled={phase === 'saving'}
        onPress={() => void (recording ? stop() : start())}
        style={({ pressed }) => ({
          width: 84,
          height: 84,
          borderRadius: 42,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: recording ? theme.colors.danger : theme.colors.primary,
          opacity: pressed || phase === 'saving' ? 0.7 : 1,
        })}
      >
        <Ionicons
          name={recording ? 'stop' : 'mic'}
          size={34}
          color={theme.dark ? theme.colors.background : theme.colors.surface}
        />
      </Pressable>
      <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">
        {recording ? 'Recording. Tap to stop.' : `Tap to record, up to ${formatDuration(maxSeconds)}`}
      </Text>
      {problem && (
        <View style={{ alignSelf: 'stretch' }}>
          <Callout
            tone="danger"
            title={problem === 'denied' ? 'Allow Defacto to use the microphone' : 'The microphone could not be used'}
            description={
              problem === 'denied'
                ? 'It is needed to record a voice note.'
                : 'Close any other app that is using it, then try again.'
            }
          >
            {problem === 'denied' && Platform.OS !== 'web' && (
              <Button label="Open settings" size="sm" variant="outline" onPress={() => void Linking.openSettings()} />
            )}
          </Callout>
        </View>
      )}
    </View>
  );
}
