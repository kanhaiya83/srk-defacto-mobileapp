import { Ionicons } from '@expo/vector-icons';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';

import { formatDuration } from './media-kinds';
import { IconButton } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

export function VideoPlayer({ uri, style }: { uri: string; style?: ViewStyle }) {
  const player = useVideoPlayer({ uri });
  return <VideoView player={player} nativeControls contentFit="contain" accessibilityLabel="Video" style={style} />;
}

const SKIP = 10;

/** Play, pause and ten seconds either way: enough for a voice note, and usable by a screen reader. */
export function AudioPlayer({ uri, durationSec }: { uri: string; durationSec?: number | null }) {
  const theme = useTheme();
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    // Otherwise nothing is heard on an iPhone whose ringer is off.
    void setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
  }, []);

  // A voice note recorded in a browser carries no length of its own.
  const total = Number.isFinite(status.duration) && status.duration > 0 ? status.duration : (durationSec ?? 0);
  const at = Math.min(status.currentTime, total || status.currentTime);

  const toggle = async () => {
    if (status.playing) return player.pause();
    if (status.didJustFinish || (total > 0 && at >= total - 0.2)) await player.seekTo(0);
    player.play();
  };

  return (
    <View style={{ gap: theme.spacing.md, alignSelf: 'stretch' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.spacing.xl }}>
        <IconButton
          icon="play-back"
          size={48}
          accessibilityLabel={`Back ${SKIP} seconds`}
          onPress={() => void player.seekTo(Math.max(0, at - SKIP))}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={status.playing ? 'Pause' : 'Play'}
          onPress={() => void toggle()}
          style={({ pressed }) => ({
            width: 64,
            height: 64,
            borderRadius: 32,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? theme.colors.primaryPressed : theme.colors.primary,
          })}
        >
          <Ionicons name={status.playing ? 'pause' : 'play'} size={28} color={theme.colors.primaryText} />
        </Pressable>
        <IconButton
          icon="play-forward"
          size={48}
          accessibilityLabel={`Forward ${SKIP} seconds`}
          onPress={() => void player.seekTo(Math.min(total, at + SKIP))}
        />
      </View>
      <View style={{ height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: theme.colors.surfaceActive }}>
        <View
          style={{ height: 4, width: `${total ? (at / total) * 100 : 0}%`, backgroundColor: theme.colors.primary }}
        />
      </View>
      <Text variant="caption" tone="muted" numeric style={{ textAlign: 'center' }}>
        {formatDuration(at)} of {formatDuration(total) || 'unknown length'}
      </Text>
    </View>
  );
}
