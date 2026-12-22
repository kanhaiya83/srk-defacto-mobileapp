import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as VideoThumbnails from 'expo-video-thumbnails';

import { typeOfFile, type PickedFile } from './media-kinds';
import type { UploadTarget } from '@/api/memo-api';
import { refreshSession } from '@/api/request';
import { API_BASE_URL } from '@/lib/env';
import { authStore } from '@/store/auth-store';

/** File handling on a phone. `files.web.ts` does the same in a browser. */

export const fileInfo = async (uri: string): Promise<{ size: number; type: string }> => {
  const file = new File(uri);
  return { size: file.size, type: file.type };
};

/** A still from a video for its preview, or null when the format cannot be read here. */
export async function videoPoster(uri: string): Promise<string | null> {
  try {
    // A moment in, because the very first frame is black on many phones.
    return (await VideoThumbnails.getThumbnailAsync(uri, { time: 500, quality: 0.75 })).uri;
  } catch {
    return VideoThumbnails.getThumbnailAsync(uri, { time: 0, quality: 0.75 }).then(
      (still) => still.uri,
      () => null
    );
  }
}

/** Opens the phone's file browser for sound files. */
export async function pickAudioFiles(): Promise<PickedFile[]> {
  const picked = await File.pickFileAsync({ mimeTypes: 'audio/*', multipleFiles: true });
  if (picked.canceled) return [];
  const folder = new Directory(Paths.cache, 'memo-audio');
  folder.create({ intermediates: true, idempotent: true });
  return Promise.all(
    picked.result.map(async (file, index) => {
      // Access to a picked file can end before a queued upload starts, so keep a copy.
      const copy = new File(folder, `${Date.now()}-${index}${file.extension}`);
      await file.copy(copy);
      return { uri: copy.uri, name: file.name, type: file.type || typeOfFile({ name: file.name, type: null }) };
    })
  );
}

/**
 * Sends a file from disk, so a long video never has to fit in memory, and iOS
 * keeps sending while the app is in the background.
 */
export async function putFile(target: UploadTarget, uri: string, onProgress?: (fraction: number) => void) {
  const viaApi = target.via === 'api';
  const url = viaApi && !/^https?:/i.test(target.url) ? `${API_BASE_URL.replace(/\/+$/, '')}${target.url}` : target.url;

  const attempt = () =>
    new File(uri).upload(url, {
      httpMethod: 'PUT',
      // Through the API it needs the session; straight to the bucket it must not carry it.
      headers: viaApi ? { ...target.headers, Authorization: `Bearer ${authStore.getToken()}` } : target.headers,
      mimeType: target.headers['Content-Type'],
      onProgress: ({ bytesSent, totalBytes }) => totalBytes > 0 && onProgress?.(bytesSent / totalBytes),
    });

  let result = await attempt();
  if (viaApi && result.status === 401) {
    authStore.setToken((await refreshSession()).accessToken);
    result = await attempt();
  }
  if (result.status >= 300) throw new Error(uploadError(result.body) ?? `Upload failed (${result.status})`);
}

function uploadError(body: string): string | null {
  try {
    const { error } = JSON.parse(body) as { error?: string | { message?: string } };
    return typeof error === 'string' ? error : (error?.message ?? null);
  } catch {
    return null;
  }
}

/** Downloads a memo and offers it to the phone's share sheet, which can also save it. */
export async function shareFile(url: string, name: string, type: string) {
  const folder = new Directory(Paths.cache, 'memo-share');
  folder.create({ intermediates: true, idempotent: true });
  const file = await File.downloadFileAsync(url, new File(folder, name), { idempotent: true });
  await Sharing.shareAsync(file.uri, { mimeType: type });
}

export const releaseUri = (_uri: string) => {};
