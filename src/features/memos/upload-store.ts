import type { QueryClient } from '@tanstack/react-query';
import { create } from 'zustand';

import { putFile, releaseUri } from './files';
import type { MediaKind } from './media-kinds';
import {
  completeMemo,
  createMemo,
  deleteMemoRequest,
  invalidateMemos,
  refreshMemoUpload,
  type CreateMemoResult,
  type MemoCapture,
  type MemoScope,
} from '@/api/memo-api';
import { getErrorMessage } from '@/api/request';

/**
 * Photo, video and audio uploads run here, outside any screen, so people can
 * keep working while a video goes up. Two at a time; a failed one stays in the
 * tray with a retry button.
 */

export interface MemoDraft {
  kind: MediaKind;
  /** LIVE when the app's own camera or microphone made it; FILE when picked from the phone. */
  capture: MemoCapture;
  uri: string;
  size: number;
  contentType: string;
  /** Always a JPEG. */
  thumb?: { uri: string; size: number } | null;
  text?: string;
  durationSec?: number | null;
  width?: number | null;
  height?: number | null;
}

export interface MemoTarget {
  scope_type: MemoScope;
  scope_id: string;
  grade_id: string | null;
  /** Shown in the upload tray, e.g. "Bold · Lot #14". */
  label: string;
}

export interface UploadTask {
  id: string;
  target: MemoTarget;
  draft: MemoDraft;
  status: 'queued' | 'uploading' | 'failed' | 'done';
  progress: number;
  error?: string;
  memoId?: string;
}

const CONCURRENCY = 2;

export const useMemoUploads = create<{ tasks: UploadTask[] }>()(() => ({ tasks: [] }));

let queryClient: QueryClient | null = null;
/** The tray registers the app's query client so a finished upload refreshes every memo view. */
export const setUploadQueryClient = (client: QueryClient) => {
  queryClient = client;
};

const update = (id: string, patch: Partial<UploadTask>) =>
  useMemoUploads.setState((s) => ({ tasks: s.tasks.map((task) => (task.id === id ? { ...task, ...patch } : task)) }));

/** Starts queued uploads while fewer than CONCURRENCY are running. */
function pump() {
  const { tasks } = useMemoUploads.getState();
  const free = CONCURRENCY - tasks.filter((task) => task.status === 'uploading').length;
  tasks
    .filter((task) => task.status === 'queued')
    .slice(0, Math.max(0, free))
    .forEach((task) => void run(task));
}

export const draftPreview = (draft: MemoDraft) => draft.thumb?.uri ?? (draft.kind === 'PHOTO' ? draft.uri : null);

/** Frees the temporary files of a draft that is no longer needed. */
export const releaseDraft = (draft: MemoDraft) => {
  releaseUri(draft.uri);
  if (draft.thumb) releaseUri(draft.thumb.uri);
};

let counter = 0;
export function enqueueMemo(target: MemoTarget, draft: MemoDraft) {
  counter += 1;
  const task: UploadTask = { id: `upload-${counter}`, target, draft, status: 'queued', progress: 0 };
  useMemoUploads.setState((s) => ({ tasks: [...s.tasks, task] }));
  pump();
}

export function retryUpload(id: string) {
  update(id, { status: 'queued', error: undefined, progress: 0 });
  pump();
}

export function dismissUpload(id: string) {
  const task = useMemoUploads.getState().tasks.find((t) => t.id === id);
  if (task) releaseDraft(task.draft);
  useMemoUploads.setState((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) }));
}

/** Drops an upload that is waiting or has failed. One being sent is left to finish. */
export async function cancelUpload(id: string) {
  const task = useMemoUploads.getState().tasks.find((t) => t.id === id);
  if (!task || task.status === 'uploading') return;
  if (task.memoId) await deleteMemoRequest(task.memoId).catch(() => undefined);
  dismissUpload(id);
}

/** On sign-out: whoever signs in next must not send, or see, these. */
export const clearUploads = () => useMemoUploads.setState({ tasks: [] });

async function run(task: UploadTask) {
  const { draft, target } = task;
  update(task.id, { status: 'uploading', progress: 0.01, error: undefined });
  try {
    let prepared: CreateMemoResult;
    if (task.memoId) {
      prepared = await refreshMemoUpload(task.memoId);
    } else {
      prepared = await createMemo({
        scope_type: target.scope_type,
        scope_id: target.scope_id,
        grade_id: target.grade_id,
        kind: draft.kind,
        text: draft.text?.trim() || undefined,
        file: {
          content_type: draft.contentType,
          size: draft.size,
          ...(draft.durationSec ? { duration_sec: Math.round(draft.durationSec * 10) / 10 } : {}),
          ...(draft.width ? { width: draft.width } : {}),
          ...(draft.height ? { height: draft.height } : {}),
        },
        ...(draft.thumb ? { thumb: { content_type: 'image/jpeg', size: draft.thumb.size } } : {}),
        capture: draft.capture,
      });
      update(task.id, { memoId: prepared.memo._id });
    }
    if (prepared.upload) {
      await putFile(prepared.upload, draft.uri, (sent) => update(task.id, { progress: Math.max(0.02, sent * 0.95) }));
    }
    if (prepared.thumb_upload && draft.thumb) {
      // A failed preview is not worth failing the memo over.
      await putFile(prepared.thumb_upload, draft.thumb.uri).catch(() => undefined);
    }
    await completeMemo(prepared.memo._id);
    update(task.id, { status: 'done', progress: 1 });
    if (queryClient) invalidateMemos(queryClient);
    // Leave "Done" visible briefly, then clear it.
    setTimeout(() => dismissUpload(task.id), 4000);
  } catch (error) {
    update(task.id, { status: 'failed', error: getErrorMessage(error, 'Upload failed') });
  } finally {
    pump();
  }
}

export const isUploading = (tasks: UploadTask[]) =>
  tasks.some((task) => task.status === 'queued' || task.status === 'uploading');
