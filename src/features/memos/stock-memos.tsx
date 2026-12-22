import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { MemoStrip } from './memo-strip';
import { KIND_ICON, SCOPE_META, sourceLine } from './scopes';
import {
  useMemoSummaries,
  useMemoSummary,
  useStockMemos,
  type Memo,
  type MemoKind,
  type MemoSourceLabel,
  type UpstreamGroup,
} from '@/api/memo-api';
import { getErrorMessage } from '@/api/request';
import { Button } from '@/components/ui/button';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Accordion } from '@/components/ui/misc';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useTheme } from '@/theme';

const KINDS: MemoKind[] = ['PHOTO', 'VIDEO', 'AUDIO', 'NOTE'];
const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

/**
 * Sits beside a stock entry's number and says which kinds of memo it has and
 * how many. A quieter "Earlier" when only the stock that went into its lot has
 * some; nothing at all otherwise. Opens the memos.
 */
export function MemoBadge({ stockLedgerId, entryNo }: { stockLedgerId?: string | null; entryNo?: string }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const { data } = useMemoSummary(stockLedgerId);
  if (!stockLedgerId || !data) return null;

  const { counts } = data;
  if (counts.total === 0 && data.history_total === 0) return null;
  const number = entryNo ?? data.entry_no;
  const color = counts.total ? theme.colors.primary : theme.colors.mutedText;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          counts.total
            ? `${plural(counts.total, 'memo')} on stock ${number}`
            : `Earlier stock in this lot has memos, stock ${number}`
        }
        hitSlop={8}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          alignSelf: 'flex-start',
          gap: 5,
          minHeight: 30,
          paddingHorizontal: 10,
          borderRadius: theme.radius.pill,
          backgroundColor: counts.total ? theme.colors.primarySoft : theme.colors.surfaceAlt,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        {counts.total ? (
          KINDS.filter((kind) => counts[kind] > 0).map((kind) => (
            <Ionicons key={kind} name={KIND_ICON[kind]} size={14} color={color} />
          ))
        ) : (
          <Ionicons name="time-outline" size={14} color={color} />
        )}
        <Text variant="label" style={{ color }}>
          {counts.total || 'Earlier'}
        </Text>
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Memos of stock ${number}`}>
        <SheetBody>
          <StockMemos stockLedgerId={stockLedgerId} />
        </SheetBody>
      </Sheet>
    </>
  );
}

const wholeLabel = (source: MemoSourceLabel) =>
  source.scope_type === 'GRN' ? 'Whole truck (GRN)' : SCOPE_META[source.scope_type].wholeName;

/**
 * The memos behind one stock entry: its grade's, those of the whole lot or GRN
 * it came from, and, to open, those of what went into that lot.
 */
export function StockMemos({
  stockLedgerId,
  path = [],
  hideSource,
}: {
  stockLedgerId: string;
  /** Entries already shown above, so a lot fed by its own output cannot loop. */
  path?: string[];
  /** When what is around it already says where the stock came from. */
  hideSource?: boolean;
}) {
  const theme = useTheme();
  const { data, isLoading, error, refetch } = useStockMemos(stockLedgerId);
  if (isLoading) return <Loading label="Loading memos…" />;
  if (error || !data) return <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />;

  const { source, memos, upstream } = data;
  const nested = path.length > 0;
  const gradeName = source?.grade_name || data.stock.grade_name || 'This grade';

  const section = (heading: string, hint: string, list: Memo[], gradeId: string | null, emptyText: string) => {
    const label = `${heading} · ${source!.title}`;
    return (
      <View style={{ gap: theme.spacing.sm }}>
        <View>
          <Text variant="heading" accessibilityRole="header">
            {heading} ({list.length})
          </Text>
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        </View>
        <MemoStrip
          target={{ scope_type: source!.scope_type, scope_id: source!.scope_id, grade_id: gradeId, label }}
          memos={list}
          canAdd={data.can_add_note && !nested}
          canAddMedia={data.can_add}
          label={label}
          emptyText={emptyText}
        />
      </View>
    );
  };

  const withMemos = upstream.filter((group) => group.total > 0 || group.history_total > 0);

  return (
    <View style={{ gap: theme.spacing.xl }}>
      {!nested && !hideSource && (
        <Text tone="muted">
          From {sourceLine(source)}
          {data.via_transfers.length > 0 && `, via transfer #${data.via_transfers.join(', #')}`}
        </Text>
      )}
      {source ? (
        <>
          {!!source.grade_id &&
            section(
              gradeName,
              'Shared by every batch of this grade',
              memos.grade,
              source.grade_id,
              `No memos for ${gradeName}.`
            )}
          {section(
            wholeLabel(source),
            `Applies to every grade of ${source.title}`,
            memos.whole,
            null,
            `No memos for the whole ${SCOPE_META[source.scope_type].noun}.`
          )}
        </>
      ) : (
        <Text tone="muted">This stock has no memos.</Text>
      )}
      {withMemos.length > 0 && (
        <Accordion
          title="Earlier history"
          caption={`${plural(upstream.length, 'input')} went into this lot`}
          defaultOpen={!nested}
        >
          <View style={{ gap: theme.spacing.sm }}>
            {withMemos.map((group) => (
              <UpstreamItem key={group.stock_ledger_id} group={group} path={[...path, stockLedgerId]} />
            ))}
            {upstream.length > withMemos.length && (
              <Text variant="caption" tone="muted">
                {plural(upstream.length - withMemos.length, 'other input')} without memos.
              </Text>
            )}
          </View>
        </Accordion>
      )}
    </View>
  );
}

const countNote = (total: number) => (total > 0 ? plural(total, 'memo') : 'Earlier memos only');

function UpstreamItem({ group, path }: { group: UpstreamGroup; path: string[] }) {
  const theme = useTheme();
  return (
    <View style={{ paddingLeft: theme.spacing.md, borderLeftWidth: 2, borderLeftColor: theme.colors.border }}>
      <Accordion
        title={[group.entry_nos.map((no) => `#${no}`).join(', '), group.source?.grade_name].filter(Boolean).join(' ')}
        caption={`${sourceLine(group.source)} · ${countNote(group.total)}`}
      >
        {path.includes(group.stock_ledger_id) ? (
          <Text tone="muted">Already shown above.</Text>
        ) : (
          <StockMemos stockLedgerId={group.stock_ledger_id} path={path} />
        )}
      </Accordion>
    </View>
  );
}

/** Every memo on the stock going into a lot, in one place, to check before processing. */
export function InputMemosButton({ inputs }: { inputs: { stockLedgerId: string; entryNo: string }[] }) {
  const [open, setOpen] = useState(false);
  const summaries = useMemoSummaries(inputs.map((input) => input.stockLedgerId));
  const withMemos = inputs.flatMap((input, index) => {
    const summary = summaries[index];
    return summary && (summary.counts.total > 0 || summary.history_total > 0) ? [{ ...input, summary }] : [];
  });
  if (withMemos.length === 0) return null;
  const total = withMemos.reduce((sum, { summary }) => sum + summary.counts.total, 0);

  return (
    <>
      <Button
        label={total ? `Input memos (${total})` : 'Input memos'}
        icon="images-outline"
        size="sm"
        variant="outline"
        onPress={() => setOpen(true)}
      />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Memos on this lot's inputs"
        subtitle={`${withMemos.length} of ${plural(inputs.length, 'input')} with memos`}
      >
        <SheetBody>
          {withMemos.map(({ stockLedgerId, entryNo, summary }, index) => (
            <Accordion
              key={stockLedgerId}
              title={[`#${entryNo}`, summary.source?.grade_name].filter(Boolean).join(' ')}
              caption={`${sourceLine(summary.source)} · ${countNote(summary.counts.total)}`}
              defaultOpen={index === 0}
            >
              <StockMemos stockLedgerId={stockLedgerId} hideSource />
            </Accordion>
          ))}
        </SheetBody>
      </Sheet>
    </>
  );
}
