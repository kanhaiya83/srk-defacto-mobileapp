import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { usePreOutward, type PreOutward } from '@/api/operations-api';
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
import { useMasterLookups } from '@/features/operations/lookups';
import { preOutwardSources, preOutwardStatus, preOutwardTotals } from '@/features/outward/pre-outward';
import { ReleaseBags } from '@/features/outward/pre-outward-actions';
import { commodityNames } from '@/features/outward/sale-order';
import { StockTags } from '@/features/stock/stock-tags';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { formatCurrency, formatDate, formatNumber, refId, refLabel } from '@/lib/format';
import { useTheme } from '@/theme';

/** A pre-outward: the stock reserved, and how much of each entry has been sent. */
export default function PreOutwardScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const goBack = useGoBack('/operations/preoutward');
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const { data: preOutward, error, refetch } = usePreOutward(id);
  const [releasing, setReleasing] = useState<PreOutward | null>(null);

  if (!preOutward) {
    return (
      <Screen>
        <Header title="Pre-outward" onBack={goBack} />
        {error ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (
          <Loading label="Loading pre-outward…" />
        )}
      </Screen>
    );
  }

  const totals = preOutwardTotals(preOutward);
  const stock = preOutwardSources(preOutward, lookups);
  const canUpdate = can('preoutward:update');
  const canSend = can('outward:create') && totals.left > 0;

  return (
    <Screen>
      <Header
        title={`Pre-Outward #${preOutward.preout_no}`}
        subtitle={formatDate(preOutward.date)}
        onBack={goBack}
        right={
          canUpdate ? (
            <Button
              icon="create-outline"
              variant="outline"
              size="sm"
              accessibilityLabel="Edit pre-outward"
              onPress={() => router.push(`/operations/preoutward/form?id=${preOutward._id}`)}
            />
          ) : undefined
        }
      />
      <Body>
        <Card>
          <Badge {...preOutwardStatus(preOutward)} style={{ marginBottom: theme.spacing.md }} />
          <ProgressBar
            value={totals.allocated ? totals.sent / totals.allocated : 0}
            label={`${formatNumber(totals.sent)} of ${formatNumber(totals.allocated)} bags sent`}
          />
          <View style={{ marginTop: theme.spacing.md }}>
            <DetailRow label="Sale order" value={`#${refLabel(preOutward.sale_order_id, 'order_no')}`} emphasis />
            <DetailRow label="Buyer" value={lookups.vendorName(refId(preOutward.sale_order_id?.vendor_id))} />
            <DetailRow label="Commodities" value={commodityNames(preOutward)} />
            <DetailRow label="Company group" value={refLabel(preOutward.company_group_id, 'group_name')} />
            <DetailRow label="Sent" value={`${formatNumber(totals.sent)} bags`} />
            <DetailRow label="Still to send" value={`${formatNumber(totals.left)} bags`} />
            {!!preOutward.remarks && <DetailRow label="Remarks" value={preOutward.remarks} />}
          </View>
        </Card>

        <SummaryStrip title="Reserved" bags={totals.allocated} weight={totals.weight} amount={totals.amount} />

        <View style={{ gap: theme.spacing.md }}>
          <SectionHeader title={`Stock (${preOutward.allocations.length})`} />
          {preOutward.allocations.length === 0 && (
            <Card>
              <Text tone="muted">Nothing is reserved. The bags were released.</Text>
            </Card>
          )}
          {preOutward.allocations.map((row, index) => {
            const entry = stock.find((item) => item.id === refId(row.stock_ledger_id));
            const left = row.remaining_bags ?? row.bags_allocated;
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
                  <Badge
                    label={left > 0 ? `${formatNumber(left)} to send` : 'Sent'}
                    tone={left > 0 ? 'warning' : 'success'}
                  />
                </View>
                <DetailRow
                  label="Reserved"
                  value={`${formatNumber(row.bags_allocated)} bags, ${formatNumber(row.allocated_weight)} kg`}
                />
                <DetailRow label="Sent" value={`${formatNumber(row.dispatched_bags ?? 0)} bags`} />
                <DetailRow
                  label="Weight per bag"
                  value={`${formatNumber(row.effective_weight_per_bag || row.weight_per_bag, 2)} kg`}
                />
                <DetailRow label="Rate" value={`${formatCurrency(row.rate_per_kg)}/kg`} />
              </Card>
            );
          })}
        </View>
      </Body>
      {(canSend || (canUpdate && totals.left > 0)) && (
        <ActionBar>
          {canUpdate && totals.left > 0 && (
            <Button
              label="Release bags"
              icon="arrow-undo-outline"
              variant="outline"
              style={{ flex: 1 }}
              onPress={() => setReleasing(preOutward)}
            />
          )}
          {canSend && (
            <Button
              label="Create outward"
              icon="cloud-upload-outline"
              style={{ flex: 1 }}
              onPress={() => router.push(`/operations/outward/form?preOutwardId=${preOutward._id}`)}
            />
          )}
        </ActionBar>
      )}
      <ReleaseBags preOutward={releasing} onClose={() => setReleasing(null)} />
    </Screen>
  );
}
