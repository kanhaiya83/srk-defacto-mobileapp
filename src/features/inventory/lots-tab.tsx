import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { EntryCard } from './stock-tab';
import { EntrySheet } from './entry-sheet';
import { getStockBreakdown, resolveId, resolveLocation, resolveName, type LookupMaps } from './helpers';
import { useUnits } from './use-units';
import type { Lot, StockLedgerEntry } from '@/api/operations-api';
import { PagedCards } from '@/components/paged-cards';
import { ProgressBar } from '@/components/progress-bar';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Accordion, DetailRow } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { StockTags } from '@/features/stock/stock-tags';
import { signed } from '@/lib/figures';
import { formatNumber } from '@/lib/format';
import { compareLotNo } from '@/lib/lot-no';
import { useTheme } from '@/theme';

interface LotStock {
  lot: Lot;
  /** The stock its outputs became. */
  outputs: StockLedgerEntry[];
}

const sumOf = (entries: StockLedgerEntry[]) =>
  entries.reduce(
    (sum, entry) => {
      const parts = getStockBreakdown(entry);
      return {
        bags: sum.bags + entry.original_bags,
        weight: sum.weight + entry.original_weight,
        left: sum.left + parts.available_bags,
      };
    },
    { bags: 0, weight: 0, left: 0 }
  );

/** Each lot that made stock: what went in, what came out, and how much of that is left. */
export function LotsTab({ entries, lots, maps }: { entries: StockLedgerEntry[]; lots: Lot[]; maps: LookupMaps }) {
  const theme = useTheme();
  const { weight } = useUnits();
  const [selected, setSelected] = useState<StockLedgerEntry | null>(null);
  const byId = useMemo(() => new Map(entries.map((entry) => [entry._id, entry])), [entries]);
  const inward = useMemo(() => entries.filter((entry) => entry.source_type === 'INWARD'), [entries]);
  const lotStock = useMemo<LotStock[]>(() => {
    const outputs = new Map<string, StockLedgerEntry[]>();
    for (const entry of entries) {
      if (entry.source_type !== 'LOT_OUTPUT') continue;
      const id = resolveId(entry.lot_id);
      outputs.set(id, [...(outputs.get(id) ?? []), entry]);
    }
    return lots
      .flatMap((lot) => {
        const made = outputs.get(lot._id);
        return made ? [{ lot, outputs: made }] : [];
      })
      .sort((a, b) => compareLotNo(b.lot, a.lot));
  }, [entries, lots]);
  const inwardSum = sumOf(inward);

  return (
    <>
      <Card>
        <Text variant="heading">Inward stock</Text>
        <Text variant="caption" tone="muted" numeric>
          {`${formatNumber(inward.length)} entries · ${formatNumber(inwardSum.bags)} bags · ${weight(inwardSum.weight)}`}
        </Text>
        <Text variant="bodyStrong" numeric style={{ marginTop: 4 }}>
          {`${formatNumber(inwardSum.left)} bags available`}
        </Text>
      </Card>
      <PagedCards
        items={lotStock}
        keyOf={({ lot }) => lot._id}
        empty="No lot has made stock yet."
        placeholder="Search lot, commodity, grade…"
        searchFields={({ lot, outputs }) => [
          `#${lot.lot_no}`,
          resolveName(lot.commodity_id, maps.commodity, 'commodity_name'),
          ...outputs.map((entry) => `#${entry.entry_no} ${resolveName(entry.grade_id, maps.grade, 'grade_name')}`),
        ]}
        render={({ lot, outputs }) => {
          const sum = sumOf(outputs);
          const into = {
            bags: lot.inputs.reduce((total, input) => total + (Number(input.bags_consumed) || 0), 0),
            weight: lot.inputs.reduce((total, input) => total + (Number(input.consumed_weight) || 0), 0),
          };
          const out = {
            bags: lot.outputs.reduce((total, output) => total + (Number(output.bags) || 0), 0),
            weight: lot.outputs.reduce(
              (total, output) => total + (Number(output.bags) || 0) * (Number(output.avg_weight_per_bag) || 0),
              0
            ),
          };
          const rest = into.weight - out.weight;
          const share = into.weight > 0 ? out.weight / into.weight : 0;
          return (
            <Card>
              <Accordion
                title={`Lot #${lot.lot_no} · ${resolveName(lot.commodity_id, maps.commodity, 'commodity_name')}`}
                caption={`${formatNumber(sum.bags)} bags · ${weight(sum.weight)} · ${formatNumber(sum.left)} bags available`}
              >
                <View style={{ gap: theme.spacing.md }}>
                  <Badge
                    label={lot.is_complete ? 'Complete' : rest > 0.01 ? `${weight(rest)} in process` : 'Running'}
                    tone={lot.is_complete ? 'success' : 'warning'}
                  />
                  <View>
                    <DetailRow label="Went in" value={`${formatNumber(into.bags)} bags, ${weight(into.weight)}`} />
                    <DetailRow label="Came out" value={`${formatNumber(out.bags)} bags, ${weight(out.weight)}`} />
                    <DetailRow
                      label={
                        lot.is_complete ? 'Shortage, out less in' : rest < -0.01 ? 'More than went in' : 'In process'
                      }
                      value={
                        lot.is_complete
                          ? signed(-rest, weight)
                          : `${formatNumber(Math.abs(into.bags - out.bags))} bags, ${weight(Math.abs(rest))}`
                      }
                      tone={lot.is_complete && rest > 0.01 ? 'danger' : 'default'}
                      emphasis
                    />
                  </View>
                  {into.weight > 0 && (
                    <ProgressBar
                      value={share}
                      label={`${(share * 100).toFixed(1)}% of the weight came out${
                        rest > 0.01 ? `, ${weight(rest)} (${((1 - share) * 100).toFixed(1)}%) did not` : ''
                      }`}
                    />
                  )}
                  <Text variant="label">{`Stock that went in (${lot.inputs.length})`}</Text>
                  {lot.inputs.map((input, index) => {
                    const entry = byId.get(resolveId(input.stock_ledger_id));
                    return (
                      <View key={input._id ?? index} style={{ gap: 3 }}>
                        <Text>
                          {entry
                            ? `#${entry.entry_no} · ${resolveName(entry.grade_id, maps.grade, 'grade_name')}`
                            : 'Stock entry'}
                        </Text>
                        <Text variant="caption" tone="muted" numeric>
                          {[
                            `${formatNumber(input.bags_consumed)} bags, ${weight(input.consumed_weight)}`,
                            entry && resolveLocation(entry.location_id, entry.sub_location_id, maps),
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                        {entry && (
                          <StockTags
                            id={entry._id}
                            entryNo={entry.entry_no}
                            source={entry.source_type}
                            lotRef={entry.lot_ref}
                          />
                        )}
                      </View>
                    );
                  })}
                  <Text variant="label">{`Stock that came out (${outputs.length})`}</Text>
                  {outputs.map((entry) => (
                    <EntryCard key={entry._id} entry={entry} maps={maps} onPress={() => setSelected(entry)} />
                  ))}
                </View>
              </Accordion>
            </Card>
          );
        }}
      />
      <EntrySheet entry={selected} maps={maps} onClose={() => setSelected(null)} />
    </>
  );
}
