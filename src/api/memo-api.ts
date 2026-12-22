import { useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import request from "./request";

/**
 * Memos: photos, videos, voice notes and text notes on a lot, a GRN or an
 * opening-stock entry — the whole of it, or one grade. Stock rows show the memos of the lot / GRN (and grade)
 * they came from; the server resolves that, through transfers too.
 */

/** LOT is a lot's output side, LOT_INPUT its input side, PRELOT a pre-lot. */
export type MemoScope = "LOT" | "GRN" | "INITIAL_STOCK" | "WBI" | "PRELOT" | "LOT_INPUT" | "WBO" | "OUTWARD";
/** LIVE: taken in the app with the camera or microphone. FILE: from the gallery or files. */
export type MemoCapture = "LIVE" | "FILE";
export type MemoKind = "PHOTO" | "VIDEO" | "AUDIO" | "NOTE";

export interface Memo {
  _id: string;
  scope_type: MemoScope;
  scope_id: string;
  grade_id: string | null;
  kind: MemoKind;
  text: string;
  status: "UPLOADING" | "READY";
  capture?: MemoCapture | null;
  created_by: string | null;
  created_by_name: string | null;
  createdAt: string;
  file: {
    content_type: string;
    size: number;
    duration_sec: number | null;
    width: number | null;
    height: number | null;
    url: string | null;
    download_url: string | null;
  } | null;
  thumb_url: string | null;
  can_delete: boolean;
}

export type MemoCounts = Record<MemoKind, number> & { total: number };

export interface MemoSourceLabel {
  scope_type: MemoScope;
  scope_id: string;
  title: string;
  date?: string;
  vehicle_no?: string;
  grade_id: string | null;
  grade_name?: string | null;
}

export interface StockMemoSummary {
  stock_ledger_id: string;
  entry_no: string;
  source: MemoSourceLabel | null;
  via_transfers: string[];
  counts: MemoCounts;
  history_total: number;
}

export interface UpstreamGroup {
  stock_ledger_id: string;
  entry_nos: string[];
  source: MemoSourceLabel | null;
  total: number;
  history_total: number;
}

export interface StockMemos {
  stock: { _id: string; entry_no: string; grade_id: string | null; grade_name: string | null };
  via_transfers: string[];
  source: MemoSourceLabel | null;
  /** Photos, video and audio (needs media storage on the server). */
  can_add: boolean;
  /** Text notes (always available with edit rights). */
  can_add_note: boolean;
  memos: { grade: Memo[]; whole: Memo[] };
  upstream: UpstreamGroup[];
}

export interface MemoConfig {
  enabled: boolean;
  delivery: "proxy" | "direct" | null;
  limits: { photo_bytes: number; video_bytes: number; audio_bytes: number; thumb_bytes: number; text_chars: number };
  max_video_seconds: number;
  max_audio_seconds: number;
  content_types: Record<"PHOTO" | "VIDEO" | "AUDIO", string[]>;
}

export interface UploadTarget {
  url: string;
  method: "PUT";
  headers: Record<string, string>;
  via: "api" | "bucket";
}

export interface CreateMemoResult {
  memo: Memo;
  upload: UploadTarget | null;
  thumb_upload: UploadTarget | null;
}

export interface CreateMemoInput {
  scope_type: MemoScope;
  scope_id: string;
  grade_id: string | null;
  kind: MemoKind;
  text?: string;
  file?: { content_type: string; size: number; duration_sec?: number; width?: number; height?: number };
  thumb?: { content_type: string; size: number; width?: number; height?: number };
  capture?: MemoCapture;
}

export const MEMO_SUMMARY = "memo-summary";
export const MEMO_STOCK = "memo-stock";
export const MEMO_SCOPE = "memo-scope";
export const MEMO_COUNTS = "memo-counts";
const MEMO_CONFIG = "memo-config";

/** A stock ledger id from a field that may hold the id or the populated row. */
export const stockIdOf = (value: unknown): string =>
  value && typeof value === "object" ? String((value as { _id?: unknown })._id ?? "") : String(value ?? "");

/** Proxied file links are relative to the API; bucket links are absolute. */
export const mediaUrl = (url: string | null | undefined): string | undefined => {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url) || url.startsWith("blob:") || url.startsWith("data:")) return url;
  return `${request.defaults.baseURL?.replace(/\/+$/, "") ?? ""}${url}`;
};

// ------------------------------------------------------------------ batching

/**
 * Collects the stock ids every <MemoBadge> on screen asks for during a short
 * window and fetches them in one request, so a table of 200 rows costs one
 * call instead of 200.
 */
type Pending = { resolve: (v: StockMemoSummary | null) => void; reject: (e: unknown) => void };
let queue = new Map<string, Pending[]>();
let timer: ReturnType<typeof setTimeout> | null = null;
const MAX_BATCH = 500;

const flush = async () => {
  timer = null;
  const batch = queue;
  queue = new Map();
  const ids = Array.from(batch.keys());
  for (let i = 0; i < ids.length; i += MAX_BATCH) {
    const chunk = ids.slice(i, i + MAX_BATCH);
    try {
      const { data } = await request.post<Record<string, StockMemoSummary>>("/api/memos/stock-summary", { ids: chunk });
      for (const id of chunk) for (const p of batch.get(id) ?? []) p.resolve(data[id] ?? null);
    } catch (error) {
      for (const id of chunk) for (const p of batch.get(id) ?? []) p.reject(error);
    }
  }
};

const loadSummary = (id: string) =>
  new Promise<StockMemoSummary | null>((resolve, reject) => {
    const list = queue.get(id) ?? [];
    list.push({ resolve, reject });
    queue.set(id, list);
    if (!timer) timer = setTimeout(flush, 15);
  });

// --------------------------------------------------------------------- hooks

export const useMemoConfig = () =>
  useQuery({
    queryKey: [MEMO_CONFIG],
    queryFn: () => request.get<MemoConfig>("/api/memos/config").then((r) => r.data),
    staleTime: 10 * 60 * 1000,
  });

export const useMemoSummary = (stockLedgerId: string | null | undefined) =>
  useQuery({
    queryKey: [MEMO_SUMMARY, stockLedgerId],
    queryFn: () => loadSummary(String(stockLedgerId)),
    enabled: !!stockLedgerId,
    staleTime: 60 * 1000,
    // A badge is decoration: never retry loudly or block the table.
    retry: false,
  });

/** Badge data for several stock rows (same cache and batching as `useMemoSummary`). */
export const useMemoSummaries = (stockLedgerIds: string[]) =>
  useQueries({
    queries: stockLedgerIds.map((id) => ({
      queryKey: [MEMO_SUMMARY, id],
      queryFn: () => loadSummary(id),
      staleTime: 60 * 1000,
      retry: false,
    })),
  }).map((q) => q.data as StockMemoSummary | null | undefined);

export const useStockMemos =(stockLedgerId: string | null | undefined, enabled = true) =>
  useQuery({
    queryKey: [MEMO_STOCK, stockLedgerId],
    queryFn: () => request.get<StockMemos>(`/api/memos/stock/${stockLedgerId}`).then((r) => r.data),
    enabled: !!stockLedgerId && enabled,
    // Signed file links last at least an hour; refresh well before that.
    staleTime: 5 * 60 * 1000,
  });

export interface ScopeMemos {
  memos: Memo[];
  can_add: boolean;
  can_add_note: boolean;
}

export const useScopeMemos = (scopeType: MemoScope, scopeId: string | null | undefined) =>
  useQuery({
    queryKey: [MEMO_SCOPE, scopeType, scopeId],
    queryFn: () =>
      request
        .get<ScopeMemos>("/api/memos", { params: { scope_type: scopeType, scope_id: scopeId } })
        .then((r) => r.data),
    enabled: !!scopeId,
    staleTime: 5 * 60 * 1000,
  });

export type ScopeCounts = Record<string, { total: number; by_grade: Record<string, number> }>;

export const useScopeMemoCounts = (scopeType: MemoScope, scopeIds: string[]) => {
  const ids = Array.from(new Set(scopeIds.filter(Boolean))).sort();
  return useQuery({
    queryKey: [MEMO_COUNTS, scopeType, ids.join(",")],
    queryFn: () =>
      request
        .get<ScopeCounts>("/api/memos/counts", { params: { scope_type: scopeType, scope_ids: ids.join(",") } })
        .then((r) => r.data),
    enabled: ids.length > 0,
    staleTime: 60 * 1000,
    retry: false,
  });
};

/** After any change, every view that could show the memo refetches. */
export const invalidateMemos = (queryClient: QueryClient) => {
  for (const key of [MEMO_SUMMARY, MEMO_STOCK, MEMO_SCOPE, MEMO_COUNTS]) {
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
};

export const createMemo = (input: CreateMemoInput) =>
  request.post<CreateMemoResult>("/api/memos", input).then((r) => r.data);

export const refreshMemoUpload = (memoId: string) =>
  request.post<CreateMemoResult>(`/api/memos/${memoId}/upload`).then((r) => r.data);

export const completeMemo = (memoId: string) =>
  request.post<Memo>(`/api/memos/${memoId}/complete`).then((r) => r.data);

export const deleteMemoRequest = (memoId: string) => request.delete(`/api/memos/${memoId}`);

export const useCreateNote = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { scope_type: MemoScope; scope_id: string; grade_id: string | null; text: string }) =>
      createMemo({ ...input, kind: "NOTE" }),
    onSuccess: () => invalidateMemos(queryClient),
  });
};

export const useUpdateMemoText = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, text }: { id: string; text: string }) =>
      request.patch<Memo>(`/api/memos/${id}`, { text }).then((r) => r.data),
    onSuccess: () => invalidateMemos(queryClient),
  });
};

export const useDeleteMemo = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteMemoRequest(id),
    onSuccess: () => invalidateMemos(queryClient),
  });
};
