import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { useOutward, useOutwardWeighBridgeEntries } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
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
import { OutwardBills } from '@/features/outward/bills';
import {
  companiesOf,
  dispatchCompany,
  outwardAmount,
  OUTWARD_LOCKED,
  trucksByOutward,
} from '@/features/outward/outward';
import { commodityNames } from '@/features/outward/sale-order';
import { StockTags } from '@/features/stock/stock-tags';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { EM_DASH, formatDate, formatDateTime, formatNumber, refId, refLabel } from '@/lib/format';
import { lotRefOf } from '@/lib/lot-no';
import { useTheme } from '@/theme';

/** An outward: what was sent, on which truck, and the bills for it. */
export default function OutwardDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const theme = useTheme();
  const goBack = useGoBack('/operations/outward');
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const { data: outward, error, refetch } = useOutward(id);
  const seesTrucks = can('wbo:read');
  const truck = trucksByOutward(useOutwardWeighBridgeEntries(undefined, seesTrucks).data).get(id);

  if (!outward) {
    return (
      <Screen>
        <Header title="Outward" onBack={goBack} />
        {error ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (
          <Loading label="Loading outward…" />
        )}
      </Screen>
    );
  }

  const canUpdate = can('outward:update');
  const preOutward = outward.dispatches[0]?.preoutward_id;

  return (
    <Screen>
      <Header
        title={`Outward #${outward.outward_no}`}
        subtitle={refLabel(outward.vendor_id, 'vendor_name')}
        onBack={goBack}
        right={
          canUpdate && !truck ? (
            <Button
              icon="create-outline"
              variant="outline"
              size="sm"
              accessibilityLabel="Edit outward"
              onPress={() => router.push(`/operations/outward/form?id=${outward._id}`)}
            />
          ) : undefined
        }
      />
      <Body>
        <Card>
          {seesTrucks && (
            <Badge
              label={truck ? `WBO ${truck.wbo_id}` : 'Not weighed'}
              tone={truck ? 'success' : 'warning'}
              style={{ marginBottom: theme.spacing.md }}
            />
          )}
          <DetailRow label="Buyer" value={refLabel(outward.vendor_id, 'vendor_name')} emphasis />
          <DetailRow label="Date" value={formatDate(outward.date)} />
          <DetailRow label="Pre-outward" value={`#${preOutward?.preout_no ?? EM_DASH}`} />
          <DetailRow label="Commodities" value={commodityNames(outward)} />
          <DetailRow label="Company group" value={refLabel(outward.company_group_id, 'group_name')} />
          <DetailRow label="Companies" value={companiesOf(outward, lookups)} />
          {truck && <DetailRow label="Vehicle" value={truck.vehicle_no} />}
          <DetailRow label="Remarks" value={outward.remarks} />
          {truck && (
            <Button
              label="Open the weigh bridge entry"
              icon="car-outline"
              variant="outline"
              size="sm"
              style={{ marginTop: theme.spacing.md }}
              onPress={() => router.push(`/operations/wbo/${truck._id}`)}
            />
          )}
          {truck && canUpdate && (
            <Text variant="caption" tone="muted" style={{ marginTop: theme.spacing.sm }}>
              {OUTWARD_LOCKED}.
            </Text>
          )}
        </Card>

        <SummaryStrip
          title="Sent"
          bags={outward.total_bags ?? 0}
          weight={outward.total_weight ?? 0}
          amount={outwardAmount(outward)}
        />

        <View style={{ gap: theme.spacing.md }}>
          <SectionHeader title={`Stock (${outward.dispatches.length})`} />
          {outward.dispatches.map((row, index) => {
            const ledger = row.stock_ledger_id;
            return (
              <Card key={row._id ?? index}>
                <View style={{ gap: 3, marginBottom: theme.spacing.sm }}>
                  <Text variant="bodyStrong">
                    {[`#${row.entry_no}`, ledger?.grade_id?.grade_name].filter(Boolean).join(' · ')}
                  </Text>
                  <StockTags
                    id={refId(ledger)}
                    entryNo={row.entry_no ?? EM_DASH}
                    source={row.source_type}
                    lotRef={lotRefOf(ledger)}
                  />
                </View>
                <DetailRow label="Company" value={dispatchCompany(row, lookups)} />
                <DetailRow label="Bags" value={formatNumber(row.bags_dispatched)} />
                <DetailRow label="Weight" value={`${formatNumber(row.dispatched_weight)} kg`} emphasis />
              </Card>
            );
          })}
        </View>

        {can('outward-bill:read') && <OutwardBills outward={outward} />}

        <Card>
          <SectionHeader title="Photos, videos and notes" caption="Loading, packing, the truck leaving" />
          <ScopeMemos scopeType="OUTWARD" scopeId={outward._id} title={`Outward #${outward.outward_no}`} />
        </Card>
        <Text variant="caption" tone="faint" style={{ textAlign: 'center' }}>
          Created {formatDateTime(outward.createdAt)} · Updated {formatDateTime(outward.updatedAt)}
        </Text>
      </Body>
      {can('outward-challan-report:read') && (
        <ActionBar>
          <Button
            label="Challan report"
            icon="receipt-outline"
            variant="outline"
            style={{ flex: 1 }}
            onPress={() => router.push(`/operations/outward-challan-report/${outward._id}`)}
          />
        </ActionBar>
      )}
    </Screen>
  );
}
