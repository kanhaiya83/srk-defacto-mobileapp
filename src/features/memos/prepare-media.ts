import { createAudioPlayer } from 'expo-audio';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { fileInfo, videoPoster } from './files';
import { fileProblem, kindOfFile, typeOfFile, type PickedFile } from './media-kinds';
import type { MemoDraft } from './upload-store';
import type { MemoCapture, MemoConfig } from '@/api/memo-api';

/** Phone photos are 3 to 8 MB; a memo only needs enough detail to see the grain. */
const MAX_SIDE = 1920;
const THUMB_SIDE = 360;

type ImageSource = Parameters<typeof ImageManipulator.manipulate>[0];

async function shrink(source: ImageSource, size: { width: number; height: number }, maxSide: number, compress: number) {
  const context = ImageManipulator.manipulate(source);
  const scale = maxSide / Math.max(size.width, size.height);
  if (scale < 1) context.resize({ width: Math.round(size.width * scale) });
  const image = await context.renderAsync();
  return image.saveAsync({ format: SaveFormat.JPEG, compress });
}

const thumbOf = async (uri: string) => {
  const image = await ImageManipulator.manipulate(uri).renderAsync();
  const thumb = await shrink(image, image, THUMB_SIDE * 1.5, 0.75);
  return { uri: thumb.uri, size: (await fileInfo(thumb.uri)).size };
};

/** Shrinks a photo to a JPEG and makes the small copy the galleries show. */
export async function photoDraft(uri: string, capture: MemoCapture): Promise<MemoDraft> {
  // Rendering applies the camera's rotation, so both copies come out upright.
  const original = await ImageManipulator.manipulate(uri).renderAsync();
  const main = await shrink(original, original, MAX_SIDE, 0.82);
  const thumb = await shrink(original, original, THUMB_SIDE, 0.75);
  return {
    kind: 'PHOTO',
    capture,
    uri: main.uri,
    size: (await fileInfo(main.uri)).size,
    contentType: 'image/jpeg',
    thumb: { uri: thumb.uri, size: (await fileInfo(thumb.uri)).size },
    width: main.width,
    height: main.height,
  };
}

export async function videoDraft(
  file: PickedFile,
  info: { size: number; contentType: string },
  capture: MemoCapture
): Promise<MemoDraft> {
  const poster = await videoPoster(file.uri);
  return {
    kind: 'VIDEO',
    capture,
    uri: file.uri,
    ...info,
    thumb: poster ? await thumbOf(poster).catch(() => null) : null,
    durationSec: file.durationSec,
    width: file.width,
    height: file.height,
  };
}

/** The length of a sound file, or null when it cannot be read within a few seconds. */
const audioDuration = (uri: string) =>
  new Promise<number | null>((resolve) => {
    const player = createAudioPlayer({ uri });
    const finish = (seconds: number | null) => {
      clearTimeout(timer);
      player.remove();
      resolve(seconds);
    };
    const timer = setTimeout(() => finish(null), 4000);
    player.addListener('playbackStatusUpdate', ({ duration }) => {
      if (duration > 0 && Number.isFinite(duration)) finish(duration);
    });
  });

/** Turns picked files into memos ready to upload, with a line for each one that cannot be used. */
export async function draftsFrom(files: PickedFile[], config: MemoConfig | undefined) {
  const drafts: MemoDraft[] = [];
  const problems: string[] = [];
  for (const file of files) {
    const kind = kindOfFile(file);
    if (!kind) {
      problems.push(`${file.name}: not a photo, video or audio file`);
      continue;
    }
    try {
      if (kind === 'PHOTO') {
        drafts.push(await photoDraft(file.uri, 'FILE'));
        continue;
      }
      const contentType = typeOfFile(file);
      const { size } = await fileInfo(file.uri);
      const problem = fileProblem({ name: file.name, kind, contentType, size }, config);
      if (problem) problems.push(problem);
      else if (kind === 'VIDEO') drafts.push(await videoDraft(file, { size, contentType }, 'FILE'));
      else {
        const durationSec = file.durationSec ?? (await audioDuration(file.uri));
        drafts.push({ kind, capture: 'FILE', uri: file.uri, size, contentType, durationSec });
      }
    } catch {
      problems.push(`${file.name} could not be read`);
    }
  }
  return { drafts, problems };
}
