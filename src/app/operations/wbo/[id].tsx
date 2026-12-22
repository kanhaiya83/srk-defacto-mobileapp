import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { useOutwardWeighBridgeEntry } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { DetailRow } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { ScopeMemos } from '@/features/memos/scope-memos';
import { isDispatched, outwardOnTruck, wboStatus } from '@/features/outward/wbo';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { formatDate, formatDateTime, formatNumber, refId } from '@/lib/format';
import { useTheme } from '@/theme';

const kg = (value?: number) => (value ? `${formatNumber(value)} kg` : null);

/** One outward weigh bridge entry: its weights, the outward on the truck, and the vehicle. */
export default function WboDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const goBack = useGoBack('/operations/wbo-loaded');
  const { can } = usePermissions();
  const { data: entry, error, refetch } = useOutwardWeighBridgeEntry(id);

  if (!entry) {
    return (
      <Screen>
        <Header title="Weigh bridge entry" onBack={goBack} />
        {error ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (
          <Loading label="Loading entry…" />
        )}
      </Screen>
    );
  }

  const canUpdate = can('wbo:update') && entry.is_mutable;
  const outwardId = refId(entry.outward_id);

  return (
    <Screen>
      <Header
        title={`WBO ${entry.wbo_id}`}
        subtitle={entry.vehicle_no || 'No vehicle recorded'}
        onBack={goBack}
        right={
          canUpdate ? (
            <Button
              icon="create-outline"
              variant="outline"
              size="sm"
              accessibilityLabel="Edit entry"
              onPress={() =>
                router.push(
                  isDispatched(entry) && can('outward:read')
                    ? `/operations/wbo/form?mode=loaded&id=${entry._id}`
                    : `/operations/wbo/form?id=${entry._id}`
                )
              }
            />
          ) : undefined
        }
      />
      <Body>
        <Card>
          <View
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, marginBottom: theme.spacing.md }}
          >
            <Badge {...wboStatus(entry)} />
            {!entry.is_mutable && <Badge label="Locked" />}
          </View>
          <SectionHeader title="Weights" />
          <DetailRow label="Empty" value={kg(entry.empty_weight)} />
          <DetailRow label="Loaded" value={kg(entry.weight_fully_loaded)} />
          <DetailRow label="Net" value={kg(entry.net_weight)} emphasis />
        </Card>

        <Card>
          <SectionHeader title="Entry" />
          <DetailRow label="Date" value={formatDate(entry.date)} />
          <DetailRow label="Slip number" value={entry.slip_number} />
          <DetailRow label="Outward" value={outwardOnTruck(entry)} />
          {!!outwardId && can('outward:read') && (
            <Button
              label="Open the outward"
              icon="arrow-forward"
              variant="outline"
              size="sm"
              style={{ marginTop: theme.spacing.md }}
              onPress={() => router.push(`/operations/outward/${outwardId}`)}
            />
          )}
        </Card>

        <Card>
          <SectionHeader title="Vehicle" />
          <DetailRow label="Vehicle no" value={entry.vehicle_no} />
          <DetailRow label="Driver" value={entry.driver_name} />
          <DetailRow label="Mobile" value={entry.mobile_no} />
          <DetailRow label="License no" value={entry.drivers_license_no} />
          <DetailRow label="RC copy no" value={entry.rc_copy_no} />
        </Card>

        <Card>
          <SectionHeader title="Photos, videos and notes" />
          <ScopeMemos scopeType="WBO" scopeId={entry._id} title={`WBO ${entry.wbo_id}`} />
        </Card>
        <Text variant="caption" tone="faint" style={{ textAlign: 'center' }}>
          Created {formatDateTime(entry.createdAt)} · Updated {formatDateTime(entry.updatedAt)}
        </Text>
      </Body>
      {canUpdate && !isDispatched(entry) && can('outward:read') && (
        <ActionBar>
          <Button
            label="Record loaded weight"
            icon="speedometer-outline"
            style={{ flex: 1 }}
            onPress={() => router.push(`/operations/wbo/form?mode=loaded&id=${entry._id}`)}
          />
        </ActionBar>
      )}
    </Screen>
  );
}
