import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { groupsCsv, groupsExcel } from './exports';
import { groupParts, groupStock, type GroupBy, type StockGroup } from './grouping';
import { fmtCurrency, type LookupMaps } from './helpers';
import { useUnits } from './use-units';
import type { StockLedgerEntry } from '@/api/operations-api';
import type { ListSort } from '@/components/list-screen';
import { PagedCards } from '@/components/paged-cards';
import { Legend, ShareBar } from '@/components/share-bar';
import { SummaryStrip } from '@/components/summary-strip';
import { Badge } from '@/components/ui/badge';
import { Card, SectionHeader } from '@/components/ui/card';
import { DetailRow, Segmented } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { ExportButton } from '@/features/export/export-button';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

const GROUPS: { value: GroupBy; label: string }[] = [
  { value: 'commodity', label: 'Commodity' },
  { value: 'company', label: 'Company' },
  { value: 'grade', label: 'Grade' },
  { value: 'location', label: 'Location' },
  { value: 'ageing', label: 'Age' },
];

const rateOf = (group: StockGroup) => (group.totalWeight > 0 ? group.totalValue / group.totalWeight : 0);
const usedOf = (group: StockGroup) => (group.totalBags > 0 ? 1 - group.availableBags / group.totalBags : 0);

const SORTS: ListSort<StockGroup>[] = [
  { key: 'name', label: 'Name', value: (group) => group.label },
  { key: 'entries', label: 'Entries', kind: 'number', value: (group) => group.entries },
  { key: 'bags', label: 'Bags', kind: 'number', value: (group) => group.totalBags },
  { key: 'value', label: 'Value', kind: 'number', value: (group) => group.totalValue },
  { key: 'left', label: 'Bags available', kind: 'number', value: (group) => group.availableBags },
  { key: 'leftValue', label: 'Value available', kind: 'number', value: (group) => group.availableValue },
  { key: 'rate', label: 'Average rate', kind: 'number', value: rateOf },
  { key: 'used', label: 'Share used', kind: 'number', value: usedOf },
];

/** The filtered stock added up by what it is, whose it is, where it is or how old it is. */
export function GroupsTab({
  entries,
  maps,
  lowStock,
}: {
  entries: StockLedgerEntry[];
  maps: LookupMaps;
  lowStock: Set<string>;
}) {
  const theme = useTheme();
  const { weight } = useUnits();
  const [by, setBy] = useState<GroupBy>('commodity');
  const groups = useMemo(() => groupStock(entries, by, maps), [entries, by, maps]);

  return (
    <View style={{ gap: theme.spacing.md }}>
      <Segmented value={by} options={GROUPS} onChange={setBy} />
      <SectionHeader
        title={`By ${by === 'ageing' ? 'age' : by}`}
        caption="Bags moved to another entry are counted once, where they are now"
        action={
          <ExportButton
            what={`stock by ${by}`}
            disabled={groups.length === 0}
            excel={() => groupsExcel(groups, by)}
            csv={{ name: `grouped-${by}`, make: () => groupsCsv(groups) }}
          />
        }
      />
      <Legend parts={PARTS} />
      <PagedCards
        key={by}
        items={groups}
        keyOf={(group) => group.key}
        empty="No stock matches the filters."
        placeholder="Search…"
        searchFields={(group) => [group.label]}
        sorts={SORTS}
        summary={(found) => (
          <SummaryStrip
            bags={found.reduce((sum, group) => sum + group.totalBags, 0)}
            weight={found.reduce((sum, group) => sum + group.totalWeight, 0)}
            amount={found.reduce((sum, group) => sum + group.totalValue, 0)}
            formatWeight={weight}
          />
        )}
        render={(group) => (
          <Card>
            <View style={{ gap: theme.spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{group.label}</Text>
                  <Text variant="caption" tone="muted">
                    {`${group.entries} ${group.entries === 1 ? 'entry' : 'entries'} · ${Math.round(usedOf(group) * 100)}% used`}
                  </Text>
                </View>
                {by === 'commodity' && lowStock.has(group.key) && <Badge label="Low" tone="danger" />}
              </View>
              <ShareBar parts={groupParts(group)} />
              <View>
                <DetailRow
                  label="Available"
                  value={`${formatNumber(group.availableBags)} bags, ${weight(group.availableWeight)}`}
                  emphasis
                />
                <DetailRow label="Available value" value={fmtCurrency(group.availableValue)} />
                <DetailRow
                  label="Total"
                  value={`${formatNumber(group.totalBags)} bags, ${weight(group.totalWeight)}`}
                />
                <DetailRow label="Total value" value={fmtCurrency(group.totalValue)} />
                <DetailRow label="Average rate" value={`${fmtCurrency(rateOf(group))}/kg`} />
                <DetailRow
                  label="Allocated, consumed, dispatched"
                  value={[group.allocatedBags, group.consumedBags, group.dispatchedBags].map((bags) => formatNumber(bags)).join(' / ')}
                />
              </View>
            </View>
          </Card>
        )}
      />
    </View>
  );
}

const PARTS = ['Available', 'Allocated', 'Consumed', 'Dispatched'].map((label, series) => ({ label, series }));
