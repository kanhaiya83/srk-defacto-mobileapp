import type { MemoConfig, MemoKind } from '@/api/memo-api';

export type MediaKind = Exclude<MemoKind, 'NOTE'>;

/** A file on this phone, as the camera, a picker or the browser hands it over. */
export interface PickedFile {
  uri: string;
  name: string;
  type?: string | null;
  durationSec?: number | null;
  width?: number | null;
  height?: number | null;
}

const EXTENSIONS: Record<string, { kind: MediaKind; type: string }> = {
  jpg: { kind: 'PHOTO', type: 'image/jpeg' },
  jpeg: { kind: 'PHOTO', type: 'image/jpeg' },
  png: { kind: 'PHOTO', type: 'image/png' },
  webp: { kind: 'PHOTO', type: 'image/webp' },
  heic: { kind: 'PHOTO', type: 'image/heic' },
  heif: { kind: 'PHOTO', type: 'image/heif' },
  mp4: { kind: 'VIDEO', type: 'video/mp4' },
  m4v: { kind: 'VIDEO', type: 'video/mp4' },
  mov: { kind: 'VIDEO', type: 'video/quicktime' },
  webm: { kind: 'VIDEO', type: 'video/webm' },
  m4a: { kind: 'AUDIO', type: 'audio/mp4' },
  mp3: { kind: 'AUDIO', type: 'audio/mpeg' },
  aac: { kind: 'AUDIO', type: 'audio/aac' },
  ogg: { kind: 'AUDIO', type: 'audio/ogg' },
  opus: { kind: 'AUDIO', type: 'audio/ogg' },
  wav: { kind: 'AUDIO', type: 'audio/wav' },
  weba: { kind: 'AUDIO', type: 'audio/webm' },
};

const byExtension = (name: string) => EXTENSIONS[name.split(/[?#]/)[0].split('.').pop()?.toLowerCase() ?? ''];

/** `video/webm;codecs=vp9` → `video/webm`. */
export const baseType = (type: string) => type.split(';')[0].trim().toLowerCase();

/** What kind of memo a file makes, by its type or failing that its name. */
export function kindOfFile({ name, type }: Pick<PickedFile, 'name' | 'type'>): MediaKind | null {
  const group = type?.toLowerCase().split('/')[0];
  if (group === 'image') return 'PHOTO';
  if (group === 'video') return 'VIDEO';
  if (group === 'audio') return 'AUDIO';
  return byExtension(name)?.kind ?? null;
}

/** The content type to upload a file as. */
export const typeOfFile = ({ name, type }: Pick<PickedFile, 'name' | 'type'>) =>
  baseType(type?.includes('/') ? type : (byExtension(name)?.type ?? ''));

/** Why the server would refuse a video or audio file, or null when it would take it. */
export function fileProblem(
  file: { name: string; kind: MediaKind; contentType: string; size: number },
  config: Pick<MemoConfig, 'limits' | 'content_types'> | undefined
): string | null {
  const allowed = config?.content_types?.[file.kind];
  if (allowed && !allowed.includes(file.contentType)) {
    return `${file.name}: this ${file.kind === 'VIDEO' ? 'video' : 'audio'} format isn’t supported`;
  }
  const limit = file.kind === 'VIDEO' ? config?.limits.video_bytes : config?.limits.audio_bytes;
  if (limit && file.size > limit) {
    return `${file.name} is ${formatBytes(file.size)}. The limit is ${formatBytes(limit)}.`;
  }
  return null;
}

/** "1:05", or nothing when the length is unknown. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '';
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  const mb = 1024 * 1024;
  if (bytes < mb) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / mb).toFixed(bytes < 10 * mb ? 1 : 0)} MB`;
}
