import axios from 'axios';

import type { PickedFile } from './media-kinds';
import type { UploadTarget } from '@/api/memo-api';
import request from '@/api/request';

/** File handling in a browser. `files.ts` does the same on a phone. */

const blobOf = async (uri: string) => (await fetch(uri)).blob();

export const fileInfo = async (uri: string): Promise<{ size: number; type: string }> => {
  const blob = await blobOf(uri);
  return { size: blob.size, type: blob.type };
};

/** A still from a video for its preview, or null when the format cannot be read here. */
export const videoPoster = (uri: string): Promise<string | null> =>
  new Promise((resolve) => {
    const video = document.createElement('video');
    const timer = setTimeout(() => resolve(null), 8000);
    const finish = (poster: string | null) => {
      clearTimeout(timer);
      resolve(poster);
    };
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      // A moment in, because the very first frame is often black.
      video.currentTime = Number.isFinite(video.duration) ? Math.min(0.5, video.duration / 3) : 0.1;
    };
    video.onseeked = () => {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext('2d')?.drawImage(video, 0, 0);
      canvas.toBlob((blob) => finish(blob ? URL.createObjectURL(blob) : null), 'image/jpeg', 0.75);
    };
    video.onerror = () => finish(null);
    video.src = uri;
  });

export const pickAudioFiles = (): Promise<PickedFile[]> =>
  new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*';
    input.multiple = true;
    input.onchange = () =>
      resolve(
        Array.from(input.files ?? []).map((file) => ({
          uri: URL.createObjectURL(file),
          name: file.name,
          type: file.type,
        }))
      );
    input.oncancel = () => resolve([]);
    input.click();
  });

export async function putFile(target: UploadTarget, uri: string, onProgress?: (fraction: number) => void) {
  const config = {
    headers: target.headers,
    // A long video takes as long as the connection needs.
    timeout: 0,
    onUploadProgress: ({ loaded, total }: { loaded: number; total?: number }) => {
      if (total) onProgress?.(loaded / total);
    },
  };
  const blob = await blobOf(uri);
  // Through the API it needs the session; straight to the bucket it must not carry it.
  if (target.via === 'api') await request.put(target.url, blob, config);
  else await axios.put(target.url, blob, { ...config, withCredentials: false });
}

export async function shareFile(url: string, name: string, _type: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
}

export const releaseUri = (uri: string) => {
  if (uri.startsWith('blob:')) URL.revokeObjectURL(uri);
};
