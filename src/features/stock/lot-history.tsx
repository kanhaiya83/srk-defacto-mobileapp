import { useState } from 'react';
import { View } from 'react-native';

import { useLotActivity, type LotActivity } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Accordion, Segmented } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

type Kind = LotActivity['kind'];

const KIND: Record<Kind, string> = {
  PRELOT_ALLOCATION: 'Stock to pre-lot',
  LOT_INPUT: 'Pre-lot to lot',
  LOT_OUTPUT: 'Lot output',
};

const ACTION: Record<LotActivity['action'], { label: string; tone: BadgeTone }> = {
  ADD: { label: 'Added', tone: 'success' },
  UPDATE: { label: 'Edited', tone: 'info' },
  REMOVE: { label: 'Removed', tone: 'danger' },
  RELEASE: { label: 'Released', tone: 'warning' },
};

/** "5 → 7" for an edit, "+5" for an addition, "−5" for a removal. */
const moved = ({ action }: LotActivity, now: number, before: number) => {
  if (action === 'ADD') return `+${formatNumber(now)}`;
  if (action !== 'UPDATE') return `−${formatNumber(before)}`;
  return now === before ? formatNumber(now) : `${formatNumber(before)} → ${formatNumber(now)}`;
};

/**
 * Every addition, edit, removal and release of stock on a pre-lot or lot,
 * newest first, from the server's append-only log.
 */
export function LotHistory({
  scope,
  id,
  title,
  kinds = scope === 'lots' ? ['LOT_INPUT', 'LOT_OUTPUT'] : ['PRELOT_ALLOCATION', 'LOT_INPUT', 'LOT_OUTPUT'],
}: {
  scope: 'pre-lots' | 'lots';
  id: string;
  title: string;
  kinds?: Kind[];
}) {
  return (
    <Card>
      <Accordion title={title} caption="Who moved what, and when">
        <Entries scope={scope} id={id} kinds={kinds} />
      </Accordion>
    </Card>
  );
}

/** Loaded once the history is opened. */
function Entries({ scope, id, kinds }: { scope: 'pre-lots' | 'lots'; id: string; kinds: Kind[] }) {
  const theme = useTheme();
  const [filter, setFilter] = useState<Kind | 'ALL'>('ALL');
  const { data, isLoading, error, refetch } = useLotActivity(scope, id);
  if (isLoading) return <Loading label="Loading history…" />;
  if (error) return <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />;

  const entries = (data ?? []).filter(
    (entry) => kinds.includes(entry.kind) && (filter === 'ALL' || entry.kind === filter)
  );
  return (
    <View style={{ gap: theme.spacing.md, paddingTop: theme.spacing.sm }}>
      {kinds.length > 1 && (
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[{ value: 'ALL', label: 'All' }, ...kinds.map((kind) => ({ value: kind, label: KIND[kind] }))]}
        />
      )}
      {entries.length === 0 && (
        <Text variant="caption" tone="muted">
          Nothing recorded yet. Changes made from now on appear here.
        </Text>
      )}
      {entries.map((entry) => {
        const lot = typeof entry.lot_id === 'object' ? entry.lot_id : null;
        const grade = typeof entry.grade_id === 'object' ? entry.grade_id?.grade_name : null;
        return (
          <View
            key={entry._id}
            style={{
              gap: 3,
              paddingTop: theme.spacing.md,
              borderTopWidth: 1,
              borderTopColor: theme.colors.border,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
              <Badge {...ACTION[entry.action]} />
              <Text variant="caption" tone="muted" style={{ flex: 1 }}>
                {[kinds.length > 1 && KIND[entry.kind], scope === 'pre-lots' && lot && `Lot #${lot.lot_no}`]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <Text variant="bodyStrong" numeric>
              {`${moved(entry, entry.bags, entry.prev_bags)} bags · ${moved(entry, entry.weight, entry.prev_weight)} kg`}
            </Text>
            <Text variant="caption" tone="muted">
              {[entry.entry_no && `#${entry.entry_no}`, grade, entry.row_date && `for ${formatDate(entry.row_date)}`]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <Text variant="caption" tone="muted">
              {[formatDateTime(entry.createdAt), entry.username].filter(Boolean).join(' · ')}
            </Text>
            {!!entry.remarks && <Text variant="caption">{entry.remarks}</Text>}
          </View>
        );
      })}
    </View>
  );
}
