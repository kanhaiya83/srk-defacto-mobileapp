import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { pendingExcel, STAGE_LABEL } from './exports';
import type { LookupMaps } from './helpers';
import { useUnits } from './use-units';
import { usePendingInward, type PendingGrnStage } from '@/api/inventory-reports-api';
import { getErrorMessage } from '@/api/request';
import { PagedCards } from '@/components/paged-cards';
import { RecordCard } from '@/components/record-card';
import type { BadgeTone } from '@/components/ui/badge';
import { SectionHeader } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Callout } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { ExportButton } from '@/features/export/export-button';
import { usePermissions } from '@/hooks/use-permissions';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

const TONE: Record<PendingGrnStage, BadgeTone> = {
  NEEDS_BILLS: 'warning',
  NEEDS_ASSIGNMENT: 'info',
  READY_FOR_INWARD: 'success',
};

/** Goods that have arrived but are not stock yet, and are in none of the stock figures. */
export function PendingTab({ maps }: { maps: LookupMaps }) {
  const theme = useTheme();
  const router = useRouter();
  const { can } = usePermissions();
  const { weight } = useUnits();
  const { data, error, refetch } = usePendingInward();
  if (!data) {
    return error ? (
      <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
    ) : (
      <Loading label="Loading arrivals…" />
    );
  }

  const openGrn = can('inward-entry:read')
    ? (id: string) => router.push(`/operations/inward-entry/billing/${id}`)
    : can('grn:read')
      ? (id: string) => router.push(`/operations/grn/${id}`)
      : undefined;
  const openWbi = can('wbi:read') ? (id: string) => router.push(`/operations/wbi/${id}`) : undefined;

  // The report names the location but only gives the id of the place in it.
  const placeOf = ({ location, sub_location_id }: { location: string; sub_location_id: string }) => {
    const id = [...maps.location].find(([, name]) => name === location)?.[0];
    return [location, maps.subLocation.get(id ?? '')?.get(sub_location_id) ?? sub_location_id]
      .filter(Boolean)
      .join(' › ');
  };

  return (
    <View style={{ gap: theme.spacing.lg }}>
      <Callout title="Not counted in stock" description="A GRN becomes stock once its inward entry is created." />
      <View style={{ alignItems: 'flex-start' }}>
        <ExportButton what="pending arrivals" excel={() => pendingExcel(data)} />
      </View>
      <View>
        <SectionHeader
          title={`Received, no inward yet (${data.totals.grn_count})`}
          caption={`${formatNumber(data.totals.grn_bags)} bags wait for bills, assignment or the inward`}
        />
        <PagedCards
          items={data.grn_without_inward}
          keyOf={(grn) => grn._id}
          empty="Every GRN has its inward."
          placeholder="Search GRN, vehicle, supplier…"
          searchFields={(grn) => [
            `GRN ${grn.grn_id}`,
            grn.wbi_id,
            grn.vehicle_no,
            ...grn.suppliers,
            ...grn.lines.map((line) => `${line.commodity} ${line.grade}`),
          ]}
          render={(grn) => (
            <RecordCard
              title={`GRN ${grn.grn_id}`}
              subtitle={[formatDate(grn.date), grn.vehicle_no, ...grn.suppliers].filter(Boolean).join(' · ')}
              badge={{ label: STAGE_LABEL[grn.stage], tone: TONE[grn.stage] }}
              fields={[
                { label: 'Bags', value: formatNumber(grn.total_bags), emphasis: true },
                {
                  label: 'Bills',
                  value: grn.bills.count
                    ? `${grn.bills.count}, ${formatNumber(grn.assigned_bags)} bags assigned`
                    : undefined,
                },
                { label: 'Bill amount', value: grn.bills.count ? formatCurrency(grn.bills.net_amount) : undefined },
              ]}
              footer={
                <View style={{ gap: theme.spacing.sm }}>
                  {grn.lines.map((line) => (
                    <View key={line._id} style={{ gap: 1 }}>
                      <Text variant="label">{`${line.commodity} · ${line.grade}`}</Text>
                      <Text variant="caption" tone="muted" numeric>
                        {`${formatNumber(line.bags)} bags in ${placeOf(line)}`}
                      </Text>
                    </View>
                  ))}
                </View>
              }
              onPress={openGrn && (() => openGrn(grn._id))}
            />
          )}
        />
      </View>
      <View>
        <SectionHeader
          title={`Weighed in, no GRN yet (${data.totals.wbi_count})`}
          caption={`${formatNumber(data.totals.wbi_bags)} bags, ${weight(data.totals.wbi_weight)} net`}
        />
        <PagedCards
          items={data.wbi_without_grn}
          keyOf={(wbi) => wbi._id}
          empty="Every weighed truck has a GRN."
          placeholder="Search WBI, vehicle, driver…"
          searchFields={(wbi) => [
            `WBI ${wbi.wbi_id}`,
            wbi.vehicle_no,
            wbi.driver_name,
            wbi.source_location,
            ...wbi.commodities,
          ]}
          render={(wbi) => (
            <RecordCard
              title={`WBI ${wbi.wbi_id}`}
              subtitle={[formatDate(wbi.date), wbi.vehicle_no, wbi.driver_name].filter(Boolean).join(' · ')}
              badge={
                wbi.weighed_empty
                  ? { label: 'Weighed empty', tone: 'success' }
                  : { label: 'Not weighed empty', tone: 'warning' }
              }
              fields={[
                { label: 'Bags', value: formatNumber(wbi.total_bags), emphasis: true },
                { label: 'Net weight', value: wbi.net_weight ? weight(wbi.net_weight) : undefined },
                { label: 'Commodities', value: wbi.commodities.join(', ') },
                { label: 'Source', value: wbi.source_location },
              ]}
              onPress={openWbi && (() => openWbi(wbi._id))}
            />
          )}
        />
      </View>
    </View>
  );
}
