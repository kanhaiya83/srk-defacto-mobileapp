import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { usePreLot } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ProgressBar } from '@/components/progress-bar';
import { SummaryStrip } from '@/components/summary-strip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { DetailRow } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { ScopeMemos } from '@/features/memos/scope-memos';
import { useMasterLookups } from '@/features/operations/lookups';
import { preLotTotals, statusBadge } from '@/features/stock/lot-figures';
import { LotHistory } from '@/features/stock/lot-history';
import { preLotSources } from '@/features/stock/rows';
import { StockTags } from '@/features/stock/stock-tags';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { formatCurrency, formatDate, formatNumber, refId } from '@/lib/format';
import { preLotStatus } from '@/lib/lot-status';
import { useTheme } from '@/theme';

/** A pre-lot: the stock in it, and what the lots have taken of each entry. */
export default function PreLotScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const goBack = useGoBack('/operations/prelot');
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const { data: preLot, error, refetch } = usePreLot(id);

  if (!preLot) {
    return (
      <Screen>
        <Header title="Pre-lot" onBack={goBack} />
        {error ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (
          <Loading label="Loading pre-lot…" />
        )}
      </Screen>
    );
  }

  const totals = preLotTotals(preLot);
  const status = preLotStatus(totals.bags, totals.consumedBags, totals.weight, totals.consumedWeight);
  const title = `Pre-Lot #${preLot.prelot_no}`;
  const stock = preLotSources(preLot, lookups);

  return (
    <Screen>
      <Header title={title} subtitle={formatDate(preLot.date)} onBack={goBack} />
      <Body>
        <Card>
          <Badge {...statusBadge(status)} style={{ marginBottom: theme.spacing.md }} />
          <ProgressBar value={status.pct / 100} label={`${Math.round(status.pct)}% consumed by lots`} />
          <View style={{ marginTop: theme.spacing.md }}>
            <DetailRow label="Commodity" value={lookups.commodityName(refId(preLot.commodity_id))} emphasis />
            <DetailRow label="Company group" value={lookups.companyGroupName(refId(preLot.company_group_id))} />
            <DetailRow
              label="Used by lots"
              value={`${formatNumber(totals.consumedBags)} bags, ${formatNumber(totals.consumedWeight)} kg`}
            />
            <DetailRow
              label="Not yet in a lot"
              value={`${formatNumber(status.pendingBags)} bags, ${formatNumber(status.pendingWeight)} kg`}
            />
            {!!preLot.remarks && <DetailRow label="Remarks" value={preLot.remarks} />}
          </View>
        </Card>

        <SummaryStrip title="Allocated" bags={totals.bags} weight={totals.weight} amount={totals.value} />

        <View style={{ gap: theme.spacing.md }}>
          <SectionHeader title={`Stock (${preLot.allocations.length})`} />
          {preLot.allocations.map((row, index) => {
            const used = totals.perRow.get(row);
            const entry = stock.find((item) => item.id === refId(row.stock_ledger_id));
            const weight = Number(row.allocated_weight) || 0;
            const rowStatus = preLotStatus(row.bags_allocated, used?.consumedBags ?? 0, weight, used?.consumedWeight);
            return (
              <Card key={row._id ?? index}>
                <View style={{ flexDirection: 'row', gap: theme.spacing.md, marginBottom: theme.spacing.sm }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text variant="bodyStrong">{`#${row.entry_no} · ${entry?.grade ?? ''}`}</Text>
                    <Text variant="caption" tone="muted">
                      {[entry?.company, entry?.place, formatDate(row.date)].filter(Boolean).join(' · ')}
                    </Text>
                    {entry && (
                      <StockTags id={entry.id} entryNo={entry.entryNo} source={entry.source} lotRef={entry.lotRef} />
                    )}
                  </View>
                  <Badge {...statusBadge(rowStatus)} />
                </View>
                <DetailRow
                  label="Allocated"
                  value={`${formatNumber(row.bags_allocated)} bags, ${formatNumber(weight)} kg`}
                />
                <DetailRow label="Used by lots" value={`${formatNumber(used?.consumedBags)} bags`} />
                <DetailRow
                  label="Remaining"
                  value={`${formatNumber(used?.remainingBags)} bags, ${formatNumber(used?.remainingWeight)} kg`}
                  emphasis
                />
                <DetailRow label="Rate" value={`${formatCurrency(row.inward_rate)}/kg`} />
              </Card>
            );
          })}
        </View>

        <Card>
          <SectionHeader title="Memos" caption="Photos, videos, voice notes and notes about this pre-lot" />
          <ScopeMemos scopeType="PRELOT" scopeId={preLot._id} title={title} />
        </Card>
        <LotHistory scope="pre-lots" id={preLot._id} title="History" />
      </Body>
      {(can('prelot:update') || can('lot:create')) && (
        <ActionBar>
          {can('prelot:update') && (
            <Button
              label="Edit"
              icon="create-outline"
              variant="outline"
              style={{ flex: 1 }}
              onPress={() => router.push(`/operations/prelot/form?id=${preLot._id}`)}
            />
          )}
          {can('lot:create') && (
            <Button
              label="Create lot"
              icon="cube-outline"
              style={{ flex: 1 }}
              onPress={() => router.push(`/operations/lot/form?prelotId=${preLot._id}`)}
            />
          )}
        </ActionBar>
      )}
    </Screen>
  );
}
