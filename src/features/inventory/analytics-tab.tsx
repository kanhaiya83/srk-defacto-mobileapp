import { useMemo, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';

import { groupParts, groupStock, type GroupBy } from './grouping';
import { buildLotMetricRows, computeTotals, resolveName, type LookupMaps } from './helpers';
import { useUnits } from './use-units';
import type { Lot, StockLedgerEntry } from '@/api/operations-api';
import { Legend, LegendKey, ShareBar, useSeriesColors } from '@/components/share-bar';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { DetailRow } from '@/components/ui/misc';
import { Select } from '@/components/ui/select';
import { Text } from '@/components/ui/text';
import { signed } from '@/lib/figures';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

/** Charts of the filtered stock, and what the lots gained or lost. */
export function AnalyticsTab({ entries, lots, maps }: { entries: StockLedgerEntry[]; lots: Lot[]; maps: LookupMaps }) {
  const theme = useTheme();
  const totals = useMemo(() => computeTotals(entries), [entries]);
  const states = [
    { label: 'Available', value: totals.available_bags, series: 0 },
    { label: 'For pre-lots', value: totals.prelot_bags, series: 1 },
    { label: 'For pre-outwards', value: totals.preoutward_bags, series: 4 },
    { label: 'Consumed', value: totals.consumed_bags, series: 2 },
    { label: 'Dispatched', value: totals.dispatched_bags, series: 3 },
  ];
  const all = states.reduce((sum, state) => sum + state.value, 0);

  return (
    <View style={{ gap: theme.spacing.lg }}>
      <LotFigures entries={entries} lots={lots} maps={maps} />
      {entries.length === 0 ? (
        <Card>
          <Text tone="muted">No stock matches the filters.</Text>
        </Card>
      ) : (
        <>
          <Card>
            <SectionHeader title="Where the stock is" caption="Bags in the entries that match the filters" />
            <View style={{ gap: theme.spacing.md }}>
              <ShareBar parts={states} height={22} />
              {states.map((state) => (
                <View key={state.label} accessible style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <View style={{ flex: 1 }}>
                    <LegendKey label={state.label} series={state.series} />
                  </View>
                  <Text numeric>{`${formatNumber(state.value)} bags`}</Text>
                  <Text variant="caption" tone="muted" numeric style={{ width: 48, textAlign: 'right' }}>
                    {`${all ? Math.round((state.value / all) * 100) : 0}%`}
                  </Text>
                </View>
              ))}
            </View>
          </Card>
          <GroupChart title="Stock by commodity" by="commodity" entries={entries} maps={maps} />
          <GroupChart title="Stock by grade" by="grade" entries={entries} maps={maps} />
          <GroupChart title="Stock by location" by="location" entries={entries} maps={maps} />
          <BagWeights entries={entries} maps={maps} />
        </>
      )}
    </View>
  );
}

const TOP = 8;

/** One bar for each group on a shared scale, longest first, with its figures written under it. */
function GroupChart({
  title,
  by,
  entries,
  maps,
}: {
  title: string;
  by: GroupBy;
  entries: StockLedgerEntry[];
  maps: LookupMaps;
}) {
  const theme = useTheme();
  const [all, setAll] = useState(false);
  const groups = useMemo(() => groupStock(entries, by, maps), [entries, by, maps]);
  const shown = all ? groups : groups.slice(0, TOP);
  const sizeOf = (group: (typeof groups)[number]) => groupParts(group).reduce((sum, part) => sum + part.value, 0);
  const longest = Math.max(...groups.map(sizeOf), 1);

  return (
    <Card>
      <SectionHeader title={title} caption="Bags" />
      <View style={{ gap: theme.spacing.lg }}>
        <Legend parts={groupParts(groups[0])} />
        {shown.map((group) => {
          const parts = groupParts(group);
          return (
            <View key={group.key} style={{ gap: 5 }}>
              <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
                <Text variant="label" style={{ flex: 1 }}>
                  {group.label}
                </Text>
                <Text variant="label" numeric>
                  {formatNumber(sizeOf(group))}
                </Text>
              </View>
              <ShareBar parts={parts} of={longest} />
              <Text variant="caption" tone="muted" numeric aria-hidden>
                {parts
                  .filter((part) => part.value > 0)
                  .map((part) => `${formatNumber(part.value)} ${part.label.toLowerCase()}`)
                  .join(' · ')}
              </Text>
            </View>
          );
        })}
        {groups.length > TOP && (
          <Button
            label={all ? 'Show fewer' : `Show all ${groups.length}`}
            variant="outline"
            size="sm"
            onPress={() => setAll(!all)}
          />
        )}
      </View>
    </Card>
  );
}

/** What complete lots lost or gained, and what running lots still hold. */
function LotFigures({ entries, lots, maps }: { entries: StockLedgerEntry[]; lots: Lot[]; maps: LookupMaps }) {
  const theme = useTheme();
  const { weight } = useUnits();
  const [group, setGroup] = useState('');
  const [commodity, setCommodity] = useState('');
  const rows = useMemo(() => buildLotMetricRows(lots, entries), [lots, entries]);
  if (rows.length === 0) return null;

  const optionsOf = (ids: string[], names: Map<string, string>) =>
    [...new Set(ids.filter(Boolean))].map((value) => ({ value, label: names.get(value) ?? '—' }));
  const found = rows.filter(
    (row) => (!group || row.companyGroupId === group) && (!commodity || row.commodityId === commodity)
  );
  const complete = found.filter((row) => row.isComplete);
  const running = found.filter((row) => !row.isComplete);
  const sum = (list: typeof rows, key: 'shortage' | 'inputWeight' | 'outputWeight' | 'inProcess') =>
    list.reduce((total, row) => total + row[key], 0);
  const shortage = sum(complete, 'shortage');
  const byCommodity = [...new Set(complete.map((row) => row.commodityId))]
    .map((id) => ({
      name: resolveName(id, maps.commodity),
      shortage: sum(
        complete.filter((row) => row.commodityId === id),
        'shortage'
      ),
    }))
    .sort((a, b) => a.shortage - b.shortage);
  const most = Math.max(...byCommodity.map((row) => Math.abs(row.shortage)), 1);
  const plural = (count: number) => `${count} ${count === 1 ? 'lot' : 'lots'}`;

  return (
    <Card>
      <SectionHeader title="Lots" caption="Weight that came out, less the weight that went in" />
      <View style={{ gap: theme.spacing.md }}>
        <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
          <Field label="Company group" style={{ flex: 1 }}>
            <Select
              value={group}
              options={optionsOf(
                rows.map((row) => row.companyGroupId),
                maps.companyGroup
              )}
              onChange={setGroup}
              title="Company group"
              placeholder="All"
              clearable
            />
          </Field>
          <Field label="Commodity" style={{ flex: 1 }}>
            <Select
              value={commodity}
              options={optionsOf(
                rows.map((row) => row.commodityId),
                maps.commodity
              )}
              onChange={setCommodity}
              title="Commodity"
              placeholder="All"
              clearable
            />
          </Field>
        </View>
        <View>
          <DetailRow
            label={`Shortage, ${plural(complete.length)} complete`}
            value={signed(shortage, weight)}
            tone={shortage < -0.01 ? 'danger' : shortage > 0.01 ? 'success' : 'default'}
            emphasis
          />
          <DetailRow label="Went into them" value={weight(sum(complete, 'inputWeight'))} />
          <DetailRow label="Came out of them" value={weight(sum(complete, 'outputWeight'))} />
          <DetailRow
            label={`In process, ${plural(running.length)} running`}
            value={weight(sum(running, 'inProcess'))}
            emphasis
          />
        </View>
        {byCommodity.length > 0 && <Text variant="label">Shortage by commodity</Text>}
        {byCommodity.map((row) => (
          <View key={row.name} accessible style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row' }}>
              <Text variant="caption" style={{ flex: 1 }}>
                {row.name}
              </Text>
              <Text variant="caption" numeric>
                {signed(row.shortage, weight)}
              </Text>
            </View>
            {/* Losses grow to the left of the middle line, gains to the right. */}
            <View style={{ flexDirection: 'row', height: 12, gap: 1 }}>
              {(['loss', 'gain'] as const).map((side) => {
                const on = side === 'loss' ? row.shortage < 0 : row.shortage > 0;
                return (
                  <View
                    key={side}
                    style={{
                      flex: 1,
                      alignItems: side === 'loss' ? 'flex-end' : 'flex-start',
                      borderColor: theme.colors.border,
                      [side === 'loss' ? 'borderRightWidth' : 'borderLeftWidth']: 1,
                    }}
                  >
                    {on && (
                      <View
                        style={{
                          width: `${(Math.abs(row.shortage) / most) * 100}%`,
                          height: 12,
                          borderRadius: 3,
                          backgroundColor: side === 'loss' ? theme.colors.danger : theme.colors.success,
                        }}
                      />
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

const POINTS = 400;
const HEIGHT = 200;

/** A round number at or above `value`: 1, 2 or 5 followed by zeros. */
const roundUp = (value: number) => {
  const power = 10 ** Math.floor(Math.log10(Math.max(value, 1)));
  return [1, 2, 5, 10].map((step) => step * power).find((step) => step >= value) ?? value;
};

/**
 * Every entry by its bags and its weight. Bags of one size fall on a line, so
 * a dot away from it was probably typed wrong. A tap names the nearest dot.
 */
function BagWeights({ entries, maps }: { entries: StockLedgerEntry[]; maps: LookupMaps }) {
  const theme = useTheme();
  const colors = useSeriesColors();
  const { weight } = useUnits();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<StockLedgerEntry | null>(null);
  const shown = useMemo(
    () => [...entries].sort((a, b) => b.original_bags - a.original_bags).slice(0, POINTS),
    [entries]
  );
  const most = {
    bags: roundUp(Math.max(...shown.map((entry) => entry.original_bags))),
    weight: roundUp(Math.max(...shown.map((entry) => entry.original_weight))),
  };
  const at = (entry: StockLedgerEntry) => ({
    x: 6 + (entry.original_bags / most.bags) * (width - 12),
    y: HEIGHT - 6 - (entry.original_weight / most.weight) * (HEIGHT - 12),
  });
  const pick = (x: number, y: number) => {
    const distance = (entry: StockLedgerEntry) => Math.hypot(at(entry).x - x, at(entry).y - y);
    setPicked(shown.reduce((best, entry) => (distance(entry) < distance(best) ? entry : best)));
  };
  const seriesOf = (entry: StockLedgerEntry) => (entry.source_type === 'INWARD' ? 0 : 1);

  return (
    <Card>
      <SectionHeader
        title="Bags and weight"
        caption={`Tap a dot to see its entry${entries.length > POINTS ? `. The ${POINTS} largest of ${entries.length}` : ''}`}
      />
      <View style={{ gap: theme.spacing.sm }}>
        <Legend
          parts={[
            { label: 'Inward', series: 0 },
            { label: 'Other stock', series: 1 },
          ]}
        />
        <Text variant="micro" tone="muted">{`Up to ${weight(most.weight)}`}</Text>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={`Chart of ${shown.length} entries by bags and weight. The same figures are in the stock ledger`}
          onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
          onStartShouldSetResponder={() => true}
          onResponderRelease={({ nativeEvent }) => pick(nativeEvent.locationX, nativeEvent.locationY)}
          style={{ height: HEIGHT }}
        >
          {width > 0 && (
            <Svg width={width} height={HEIGHT} pointerEvents="none">
              {[0, 0.25, 0.5, 0.75, 1].map((step) => (
                <Line
                  key={step}
                  x1={0}
                  x2={width}
                  y1={6 + step * (HEIGHT - 12)}
                  y2={6 + step * (HEIGHT - 12)}
                  stroke={theme.colors.border}
                  strokeWidth={1}
                />
              ))}
              {shown.map((entry) => (
                <Circle
                  key={entry._id}
                  cx={at(entry).x}
                  cy={at(entry).y}
                  r={entry === picked ? 7 : 4.5}
                  fill={colors[seriesOf(entry)]}
                  stroke={entry === picked ? theme.colors.text : theme.colors.surface}
                  strokeWidth={1.5}
                />
              ))}
            </Svg>
          )}
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="micro" tone="muted">
            0 bags
          </Text>
          <Text variant="micro" tone="muted">{`${formatNumber(most.bags)} bags`}</Text>
        </View>
        {picked && (
          <Text accessibilityLiveRegion="polite">
            {`#${picked.entry_no} · ${resolveName(picked.commodity_id, maps.commodity, 'commodity_name')}: ${formatNumber(picked.original_bags)} bags, ${weight(picked.original_weight)}`}
          </Text>
        )}
      </View>
    </Card>
  );
}
