import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { useGenerateGrnEntry, useInwardWeighBridgeEntries } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { DetailRow } from '@/components/ui/misc';
import { Body, Header, Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { ScopeMemos } from '@/features/memos/scope-memos';
import { gradesOfGrn } from '@/features/memos/scopes';
import { bagsShort, bagsUsedIn } from '@/features/operations/grn';
import { useGrnDocument } from '@/features/operations/grn-print';
import { useMasterLookups } from '@/features/operations/lookups';
import { isWeighed } from '@/features/operations/wbi';
import { PrintButtons } from '@/features/print/print-buttons';
import { wbiOfGrn } from '@/lib/grn-wbi';
import { useModulePermissions, usePermissions } from '@/hooks/use-permissions';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

export default function GrnDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const lookups = useMasterLookups();
  const { data: grn, isLoading, isError, error, refetch } = useGenerateGrnEntry(id);
  const { can } = usePermissions();
  const { data: wbis } = useInwardWeighBridgeEntries(null, can('wbi:read'));
  const documentOf = useGrnDocument(lookups, wbis);
  const { canUpdate } = useModulePermissions('grn');

  const tareOf = (configId: string) => {
    const config = lookups.raw.bagTypeConfigs.find((item) => item._id === configId);
    return config ? ` · bag weighs ${formatNumber(config.bag_weight)} kg` : '';
  };

  if (isLoading) {
    return (
      <Screen>
        <Header title="GRN" />
        <Loading label="Loading GRN…" />
      </Screen>
    );
  }

  if (isError || !grn) {
    return (
      <Screen>
        <Header title="GRN" />
        <ErrorState message={error ? getErrorMessage(error) : undefined} onRetry={() => void refetch()} />
      </Screen>
    );
  }

  const wbi = wbiOfGrn(wbis, grn);
  const bagsUsed = bagsUsedIn(grn);
  const short = bagsShort(grn);

  return (
    <Screen edges={['top']}>
      <Header
        title={`GRN ${grn.grn_id}`}
        subtitle={`WBI ${grn.wbi_id} · ${formatDate(grn.date)}`}
        right={
          canUpdate && (grn.is_mutable ?? true) ? (
            <Button
              icon="create-outline"
              variant="outline"
              size="sm"
              accessibilityLabel="Edit GRN"
              onPress={() => router.push(`/operations/grn/form?id=${grn._id}`)}
            />
          ) : undefined
        }
      />

      <Body>
        <Card>
          <View
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, marginBottom: theme.spacing.md }}
          >
            <Badge
              label={short > 0 ? `${formatNumber(short)} bags short` : 'Complete'}
              tone={short > 0 ? 'warning' : 'success'}
            />
            {!grn.is_mutable && <Badge label="Locked: in an inward entry" tone="info" />}
          </View>

          <DetailRow label="Total bags on WBI" value={formatNumber(grn.total_bags)} />
          <DetailRow label="Bags booked" value={formatNumber(bagsUsed)} emphasis />
          <DetailRow label="Unaccounted" value={formatNumber(short)} tone={short > 0 ? 'warning' : 'success'} />
          <DetailRow label="Vehicle" value={wbi?.vehicle_no} />
          <DetailRow label="Source" value={lookups.sourceLocationName(wbi?.source_location_id)} />
          <DetailRow
            label="Net weight"
            value={
              wbi
                ? wbi.no_weighbridge
                  ? 'No weigh bridge'
                  : isWeighed(wbi)
                    ? `${formatNumber(wbi.net_weight)} kg`
                    : 'Not weighed empty yet'
                : null
            }
          />
        </Card>

        <PrintButtons make={() => documentOf(grn)} />

        <SectionHeader title="Entries" caption={`${grn.entries?.length ?? 0} in all`} />

        {(grn.entries ?? []).map((entry, index) => (
          <Card key={entry._id || index}>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                gap: theme.spacing.md,
                marginBottom: theme.spacing.sm,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">
                  {lookups.commodityName(entry.commodity_id)} · {lookups.gradeName(entry.grade_id)}
                </Text>
                <Text variant="caption" tone="muted">
                  {lookups.bagConfigName(entry.bag_type_id)}
                  {tareOf(entry.bag_type_id)}
                </Text>
              </View>
              <Text variant="title" tone="primary" numeric>
                {formatNumber(entry.bags_used)}
              </Text>
            </View>

            <DetailRow label="Location" value={lookups.locationName(entry.location_id)} />
            <DetailRow label="Sub-location" value={lookups.subLocationName(entry.location_id, entry.sub_location_id)} />
            <DetailRow label="Sample">
              <Badge
                label={entry.sample_collected ? 'Collected' : 'Not collected'}
                tone={entry.sample_collected ? 'success' : 'warning'}
              />
            </DetailRow>
            {!entry.sample_collected && !!entry.sample_not_collected_reason && (
              <DetailRow label="Reason" value={entry.sample_not_collected_reason} />
            )}
            {!!entry.remarks && <DetailRow label="Remarks" value={entry.remarks} />}
          </Card>
        ))}

        <Card>
          <SectionHeader
            title="Memos"
            caption="They show on this inward's stock wherever it is used next. You can add them at any time."
          />
          <ScopeMemos
            scopeType="GRN"
            scopeId={grn._id}
            title={`GRN ${grn.grn_id}`}
            grades={gradesOfGrn(grn.entries, lookups.gradeName)}
          />
        </Card>

        <Text variant="caption" tone="faint" style={{ textAlign: 'center' }}>
          Created {formatDateTime(grn.createdAt)} · Updated {formatDateTime(grn.updatedAt)}
        </Text>
      </Body>
    </Screen>
  );
}
