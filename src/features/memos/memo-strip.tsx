import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { AddMemoButton } from './memo-add';
import { MemoLightbox } from './memo-lightbox';
import { MemoTile, PendingTile, StagedTile } from './memo-tiles';
import type { MemoStage } from './use-memo-stage';
import { enqueueMemo, useMemoUploads, type MemoTarget } from './upload-store';
import { useCreateNote, type Memo } from '@/api/memo-api';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { toastApiError } from '@/lib/api-error';
import { useTheme } from '@/theme';

/**
 * The memos of one record, or of one grade of it, with an "Add memo" button.
 * Uploads show in place with their progress, and a failed one offers a retry.
 *
 * Give it `stage` instead of `target` while the record has not been saved:
 * memos then wait on this phone until it is.
 */
export function MemoStrip({
  target,
  stage,
  label,
  memos = [],
  canAdd,
  canAddMedia,
  emptyText = 'None yet.',
}: {
  target?: MemoTarget;
  stage?: { store: MemoStage; key: string };
  /** "Bold · Lot #14". */
  label: string;
  memos?: Memo[];
  canAdd: boolean;
  canAddMedia: boolean;
  emptyText?: string;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState<number | null>(null);
  const createNote = useCreateNote();
  const tasks = useMemoUploads((s) => s.tasks);

  const pending = target
    ? tasks.filter(
        (task) =>
          task.status !== 'done' &&
          task.target.scope_type === target.scope_type &&
          task.target.scope_id === target.scope_id &&
          task.target.grade_id === target.grade_id
      )
    : [];
  const staged = stage ? stage.store.items(stage.key) : [];

  const addNote = async (text: string) => {
    if (stage) return stage.store.add(stage.key, [{ note: text }]);
    if (!target) return;
    const { scope_type, scope_id, grade_id } = target;
    try {
      await createNote.mutateAsync({ scope_type, scope_id, grade_id, text });
      toast.success('Note saved');
    } catch (error) {
      toastApiError(error, 'Could not save the note');
      throw error;
    }
  };

  const empty = memos.length + pending.length + staged.length === 0;

  return (
    <View style={{ gap: theme.spacing.sm }}>
      {empty ? (
        <Text variant="caption" tone="muted">
          {emptyText}
        </Text>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: theme.spacing.sm }}
          keyboardShouldPersistTaps="handled"
        >
          {memos.map((memo, index) => (
            <MemoTile
              key={memo._id}
              memo={memo}
              position={`${index + 1} of ${memos.length}`}
              onOpen={() => setOpen(index)}
            />
          ))}
          {pending.map((task) => (
            <PendingTile key={task.id} task={task} />
          ))}
          {staged.map((item) => (
            <StagedTile
              key={item.key}
              draft={item.draft}
              note={item.note}
              onRemove={() => stage?.store.remove(stage.key, item.key)}
            />
          ))}
        </ScrollView>
      )}
      {canAdd && (target || stage) && (
        <AddMemoButton
          targetLabel={label}
          allowMedia={canAddMedia}
          onDrafts={(drafts) =>
            stage
              ? stage.store.add(
                  stage.key,
                  drafts.map((draft) => ({ draft }))
                )
              : drafts.forEach((draft) => target && enqueueMemo(target, draft))
          }
          onNote={addNote}
        />
      )}
      <MemoLightbox memos={memos} index={open} onIndexChange={setOpen} context={label} />
    </View>
  );
}
