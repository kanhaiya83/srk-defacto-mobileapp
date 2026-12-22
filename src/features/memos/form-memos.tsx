import { MemoStrip } from './memo-strip';
import { SCOPE_META, useCanAddMemos } from './scopes';
import { WHOLE, type MemoStage } from './use-memo-stage';
import { useMemoConfig, useScopeMemos, type MemoScope } from '@/api/memo-api';
import { Text } from '@/components/ui/text';

/** The memo section of a form, for the whole record or for one line's grade. */
export function FormMemos({
  scopeType,
  recordId,
  title,
  stage,
  line,
}: {
  scopeType: MemoScope;
  /** Set when editing a saved record. */
  recordId?: string;
  /** "WBI 12", "GRN 7". */
  title: string;
  stage: MemoStage;
  /** Left out for the whole record. */
  line?: { key: string; gradeId: string; gradeName: string };
}) {
  const canAdd = useCanAddMemos(scopeType);
  const { data: config } = useMemoConfig();
  const { data } = useScopeMemos(scopeType, recordId);
  const { wholeName, noun } = SCOPE_META[scopeType];

  if (line && !line.gradeId) {
    return (
      <Text variant="caption" tone="muted">
        Pick a grade to add memos for it.
      </Text>
    );
  }

  const gradeId = line?.gradeId ?? null;
  const label = `${line?.gradeName ?? wholeName} · ${title}`;
  const shared = { label, canAdd, canAddMedia: config?.enabled ?? false };

  return recordId ? (
    <MemoStrip
      {...shared}
      target={{ scope_type: scopeType, scope_id: recordId, grade_id: gradeId, label }}
      memos={(data?.memos ?? []).filter((memo) => (memo.grade_id ?? null) === gradeId)}
    />
  ) : (
    <MemoStrip
      {...shared}
      stage={{ store: stage, key: line?.key ?? WHOLE }}
      emptyText={`None yet. What you add here uploads once the ${noun} is saved.`}
    />
  );
}
