import { beforeEach, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  createMemo: vi.fn(),
  refreshMemoUpload: vi.fn(),
  completeMemo: vi.fn(),
  deleteMemoRequest: vi.fn(),
  invalidateMemos: vi.fn(),
}));
const files = vi.hoisted(() => ({ putFile: vi.fn(), releaseUri: vi.fn() }));
vi.mock('@/api/memo-api', () => api);
vi.mock('@/api/request', () => ({ getErrorMessage: (e: Error) => e.message }));
vi.mock('./files', () => files);

const { cancelUpload, clearUploads, enqueueMemo, retryUpload, useMemoUploads } = await import('./upload-store');

const target = { scope_type: 'WBI' as const, scope_id: 'w1', grade_id: null, label: 'Whole truck' };
const draft = {
  kind: 'PHOTO' as const,
  capture: 'LIVE' as const,
  uri: 'file:///a.jpg',
  size: 10,
  contentType: 'image/jpeg',
  thumb: { uri: 'file:///t.jpg', size: 2 },
  text: '  dusty ',
};
const upload = { url: '/x', method: 'PUT', headers: {}, via: 'api' };
const tasks = () => useMemoUploads.getState().tasks;
const settle = () => vi.waitFor(() => expect(tasks().some((t) => t.status === 'uploading')).toBe(false));

beforeEach(() => {
  vi.resetAllMocks();
  clearUploads();
  api.createMemo.mockResolvedValue({ memo: { _id: 'm1' }, upload, thumb_upload: upload });
  api.refreshMemoUpload.mockResolvedValue({ memo: { _id: 'm1' }, upload, thumb_upload: null });
  api.deleteMemoRequest.mockResolvedValue(undefined);
  files.putFile.mockResolvedValue(undefined);
});

it('creates the memo, sends both files, then completes it', async () => {
  enqueueMemo(target, draft);
  await settle();
  expect(api.createMemo.mock.calls[0][0]).toMatchObject({ kind: 'PHOTO', text: 'dusty', capture: 'LIVE' });
  expect(files.putFile.mock.calls.map((call) => call[1])).toEqual(['file:///a.jpg', 'file:///t.jpg']);
  expect(api.completeMemo).toHaveBeenCalledWith('m1');
  expect(tasks()[0].status).toBe('done');
});

it('still saves the memo when only its preview fails', async () => {
  files.putFile.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('no'));
  enqueueMemo(target, draft);
  await settle();
  expect(tasks()[0].status).toBe('done');
});

it('retries a failed upload without creating the memo again', async () => {
  files.putFile.mockRejectedValueOnce(new Error('connection lost'));
  enqueueMemo(target, draft);
  await settle();
  expect(tasks()[0]).toMatchObject({ status: 'failed', error: 'connection lost', memoId: 'm1' });
  retryUpload(tasks()[0].id);
  await settle();
  expect(api.createMemo).toHaveBeenCalledTimes(1);
  expect(tasks()[0].status).toBe('done');
});

it('removes the half-made memo when a failed upload is discarded', async () => {
  files.putFile.mockRejectedValue(new Error('no'));
  enqueueMemo(target, draft);
  await settle();
  await cancelUpload(tasks()[0].id);
  expect(api.deleteMemoRequest).toHaveBeenCalledWith('m1');
  expect(tasks()).toEqual([]);
});

it('sends two at a time and then the rest', async () => {
  const release: (() => void)[] = [];
  files.putFile.mockImplementation(() => new Promise<void>((resolve) => release.push(resolve)));
  api.createMemo.mockResolvedValue({ memo: { _id: 'm1' }, upload, thumb_upload: null });
  for (let i = 0; i < 3; i += 1) enqueueMemo(target, draft);
  await vi.waitFor(() => expect(release).toHaveLength(2));
  expect(tasks().map((t) => t.status)).toEqual(['uploading', 'uploading', 'queued']);
  release[0]();
  await vi.waitFor(() => expect(release).toHaveLength(3));
  release.forEach((done) => done());
  await settle();
  expect(tasks().every((t) => t.status === 'done')).toBe(true);
});
