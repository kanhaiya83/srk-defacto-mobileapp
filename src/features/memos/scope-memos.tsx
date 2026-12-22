import { useState } from 'react';
import { View } from 'react-native';

import { MemoStrip } from './memo-strip';
import { SCOPE_META, type ScopeGrade } from './scopes';
import { useScopeMemoCounts, useScopeMemos, type Memo, type MemoScope } from '@/api/memo-api';
import { getErrorMessage } from '@/api/request';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useMasterLookups } from '@/features/operations/lookups';
import { useTheme } from '@/theme';

export interface MemoRecord {
  scopeType: MemoScope;
  scopeId: string;
  /** "Lot #14", "GRN 7". */
  title: string;
  grades?: ScopeGrade[];
}

/**
 * All memos of a record: one row for the whole of it, then one per grade. A
 * grade's memos are shared by all of its batches or lines.
 */
export function ScopeMemos({ scopeType, scopeId, title, grades = [] }: MemoRecord) {
  const theme = useTheme();
  const { gradeName } = useMasterLookups();
  const { data, isLoading, error, refetch } = useScopeMemos(scopeType, scopeId);
  const { wholeName, gradeless } = SCOPE_META[scopeType];

  if (isLoading) return <Loading label="Loading memos…" />;
  if (error) return <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />;

  const byGrade = new Map<string | null, Memo[]>();
  for (const memo of data?.memos ?? []) {
    byGrade.set(memo.grade_id ?? null, [...(byGrade.get(memo.grade_id ?? null) ?? []), memo]);
  }

  const known = new Set<string | null>([null, ...grades.map((grade) => grade.id)]);
  const rows: { id: string | null; name: string; note?: string }[] = [
    { id: null, name: wholeName, note: gradeless ? undefined : 'Applies to every grade' },
    ...grades,
    // Memos of a grade whose line or output has since been removed.
    ...[...byGrade.keys()]
      .filter((id) => !known.has(id))
      .map((id) => ({ id, name: gradeName(id!), note: 'No longer on this record' })),
  ];

  return (
    <View style={{ gap: theme.spacing.xl }}>
      {rows.map((row) => {
        const memos = byGrade.get(row.id) ?? [];
        const label = `${row.name} · ${title}`;
        return (
          <View key={row.id ?? 'whole'} style={{ gap: theme.spacing.sm }}>
            <View>
              <Text variant="heading" accessibilityRole="header">
                {row.name} ({memos.length})
              </Text>
              {!!row.note && (
                <Text variant="caption" tone="muted">
                  {row.note}
                </Text>
              )}
            </View>
            <MemoStrip
              target={{ scope_type: scopeType, scope_id: scopeId, grade_id: row.id, label }}
              memos={memos}
              canAdd={data?.can_add_note ?? false}
              canAddMedia={data?.can_add ?? false}
              label={label}
            />
          </View>
        );
      })}
    </View>
  );
}

/** The same, in a sheet opened from a list. */
export function ScopeMemosSheet({ record, onClose }: { record: MemoRecord | null; onClose: () => void }) {
  return (
    <Sheet
      open={record !== null}
      onClose={onClose}
      title={record ? `Memos of ${record.title}` : ''}
      subtitle={record ? SCOPE_META[record.scopeType].description : undefined}
    >
      <SheetBody>{record && <ScopeMemos {...record} />}</SheetBody>
    </Sheet>
  );
}

/**
 * Memos for a list: gives each card its button with a count, and the sheet to
 * put once on the screen.
 */
export function useListMemos(scopeType: MemoScope, ids: string[]) {
  const [open, setOpen] = useState<MemoRecord | null>(null);
  const { data: counts } = useScopeMemoCounts(scopeType, ids);
  return {
    memosOf: (scopeId: string, title: string, grades?: ScopeGrade[]) => ({
      count: counts?.[scopeId]?.total,
      onPress: () => setOpen({ scopeType, scopeId, title, grades }),
    }),
    memoSheet: <ScopeMemosSheet record={open} onClose={() => setOpen(null)} />,
  };
}
