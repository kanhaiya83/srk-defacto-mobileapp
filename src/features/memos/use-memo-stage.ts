import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { SCOPE_META } from './scopes';
import { enqueueMemo, releaseDraft, type MemoDraft } from './upload-store';
import { createMemo, invalidateMemos, type MemoScope } from '@/api/memo-api';
import { toast } from '@/components/ui/toast';

/** Memos about the whole record; a line's own are kept under the line's id. */
export const WHOLE = '';

export interface StagedMemo {
  key: string;
  draft?: MemoDraft;
  note?: string;
}

let counter = 0;

/**
 * Memos added to a form before its record exists. They wait here and are sent
 * once it is saved; a record being edited saves its memos straight away.
 */
export function useMemoStage() {
  const queryClient = useQueryClient();
  const [stage, setStage] = useState<Record<string, StagedMemo[]>>({});

  const add = (key: string, items: Omit<StagedMemo, 'key'>[]) =>
    setStage((current) => ({
      ...current,
      [key]: [...(current[key] ?? []), ...items.map((item) => ({ ...item, key: `memo-${(counter += 1)}` }))],
    }));

  const remove = (key: string, itemKey: string) => {
    const item = stage[key]?.find((memo) => memo.key === itemKey);
    if (item?.draft) releaseDraft(item.draft);
    setStage((current) => ({ ...current, [key]: (current[key] ?? []).filter((memo) => memo.key !== itemKey) }));
  };

  /** Forgets a line's memos when the line is removed. */
  const drop = (key: string) => {
    stage[key]?.forEach((memo) => memo.draft && releaseDraft(memo.draft));
    setStage(({ [key]: _dropped, ...rest }) => rest);
  };

  /** Sends everything held to the record just created. A line's memos go to the grade it has now. */
  const flush = async (
    record: { scopeType: MemoScope; id: string; title: string },
    lines: { key: string; grade_id: string }[] = [],
    gradeName: (id: string) => string = () => ''
  ) => {
    const notes: Promise<unknown>[] = [];
    for (const [key, items] of Object.entries(stage)) {
      const gradeId = key === WHOLE ? null : (lines.find((line) => line.key === key)?.grade_id ?? '');
      if (gradeId === '') continue;
      const target = { scope_type: record.scopeType, scope_id: record.id, grade_id: gradeId };
      const label = `${gradeId ? gradeName(gradeId) : SCOPE_META[record.scopeType].wholeName} · ${record.title}`;
      for (const { draft, note } of items) {
        if (draft) enqueueMemo({ ...target, label }, draft);
        else if (note) notes.push(createMemo({ ...target, kind: 'NOTE', text: note }));
      }
    }
    const failed = (await Promise.allSettled(notes)).filter((result) => result.status === 'rejected').length;
    if (failed) toast.error(`${failed} note${failed === 1 ? '' : 's'} could not be saved`);
    invalidateMemos(queryClient);
    setStage({});
  };

  return {
    add,
    remove,
    drop,
    flush,
    items: (key: string) => stage[key] ?? [],
    count: (key: string) => stage[key]?.length ?? 0,
    total: Object.values(stage).reduce((sum, items) => sum + items.length, 0),
  };
}

export type MemoStage = ReturnType<typeof useMemoStage>;
