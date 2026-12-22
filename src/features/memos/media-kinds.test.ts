import { describe, expect, it } from 'vitest';

import { fileProblem, formatBytes, formatDuration, kindOfFile, typeOfFile } from './media-kinds';

const config = {
  limits: {
    photo_bytes: 1,
    video_bytes: 50 * 1024 * 1024,
    audio_bytes: 5 * 1024 * 1024,
    thumb_bytes: 1,
    text_chars: 1,
  },
  content_types: { PHOTO: ['image/jpeg'], VIDEO: ['video/mp4', 'video/quicktime'], AUDIO: ['audio/mp4'] },
};

describe('reading a picked file', () => {
  it('goes by the type, and by the name when a phone gives none', () => {
    expect(kindOfFile({ name: 'x', type: 'video/webm;codecs=vp9' })).toBe('VIDEO');
    expect(kindOfFile({ name: 'IMG_1.HEIC', type: '' })).toBe('PHOTO');
    expect(kindOfFile({ name: 'note.m4a', type: null })).toBe('AUDIO');
    expect(kindOfFile({ name: 'bill.pdf', type: 'application/pdf' })).toBeNull();
  });

  it('strips codecs from the type it uploads as', () => {
    expect(typeOfFile({ name: 'a', type: 'audio/webm;codecs=opus' })).toBe('audio/webm');
    expect(typeOfFile({ name: 'clip.mov', type: undefined })).toBe('video/quicktime');
  });
});

describe('fileProblem', () => {
  const video = { name: 'a.mp4', kind: 'VIDEO' as const, contentType: 'video/mp4', size: 1000 };
  it('accepts what the server would', () => {
    expect(fileProblem(video, config)).toBeNull();
    expect(fileProblem(video, undefined)).toBeNull();
  });
  it('names the format or the limit', () => {
    expect(fileProblem({ ...video, contentType: 'video/x-matroska' }, config)).toMatch(/format isn’t supported/);
    expect(fileProblem({ ...video, size: 60 * 1024 * 1024 }, config)).toBe('a.mp4 is 60 MB. The limit is 50 MB.');
  });
});

it('formats lengths and sizes', () => {
  expect([formatDuration(65), formatDuration(0), formatDuration(null)]).toEqual(['1:05', '0:00', '']);
  expect([formatBytes(10), formatBytes(2.5 * 1024 * 1024), formatBytes(40 * 1024 * 1024)]).toEqual([
    '1 KB',
    '2.5 MB',
    '40 MB',
  ]);
});
