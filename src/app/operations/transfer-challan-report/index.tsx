import { useRouter } from 'expo-router';

import { useTransferChallans, type TransferChallan } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Header, Screen } from '@/components/ui/screen';
import { ExportButton } from '@/features/export/export-button';
import { useMasterLookups } from '@/features/operations/lookups';
import { challanNo, destinationOf, itemsOf, sourcesOf } from '@/features/stock/transfer';
import { challanListExcel, challanTotals, goesTo } from '@/features/stock/transfer-challan';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useFieldFilters } from '@/hooks/use-field-filters';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';

const kg = (value: number | null) => (value === null ? null : `${formatNumber(value)} kg`);

/** One inter-transfer slip per truck, with what the weigh bridge found. */
export default function TransferChallanReportScreen() {
  const router = useRouter();
  const lookups = useMasterLookups();
  const dateFilter = useDateRangeFilter({
    storageKey: 'transfer-challan-report',
    fields: entryDateFields('Challan date'),
  });
  const list = useTransferChallans({ range: dateFilter.query });
  const filters = useFieldFilters<TransferChallan>([
    {
      key: 'group',
      label: 'Company group',
      options: lookups.companyGroupOptions,
      of: (challan) => [goesTo(challan).group],
    },
    {
      key: 'location',
      label: 'Destination location',
      options: lookups.locationOptions,
      of: (challan) => [goesTo(challan).location],
    },
  ]);

  return (
    <Screen>
      <Header title="Transfer Challans" subtitle="One slip per truck, with its weight check" />
      <ListBody<TransferChallan>
        items={filters.apply(list.data ?? [])}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(challan) => challan._id}
        dateFilter={dateFilter}
        fieldFilters={filters}
        noun="challans"
        toolbar={(visible) => (
          <ExportButton
            what="transfer challans"
            disabled={visible.length === 0}
            excel={() => challanListExcel(visible, dateFilter.range)}
          />
        )}
        searchPlaceholder="Search challan, vehicle, driver…"
        searchFields={(challan) => [
          challanNo(challan),
          challan.book_no,
          challan.vehicle_no,
          challan.driver_name,
          challan.transporter,
          challan.bilty_no,
          challan.slip_number,
          itemsOf(challan),
        ]}
        sorts={[
          { key: 'no', label: 'Challan number', kind: 'number', value: (challan) => challan.challan_no },
          { key: 'date', label: 'Date', kind: 'date', value: (challan) => challan.date },
          { key: 'vehicle', label: 'Vehicle', value: (challan) => challan.vehicle_no },
          { key: 'from', label: 'From', value: sourcesOf },
          { key: 'to', label: 'To', value: destinationOf },
          { key: 'bags', label: 'Bags', kind: 'number', value: (challan) => challan.totals.bags },
          { key: 'weight', label: 'Sheet weight', kind: 'number', value: (challan) => challan.totals.sheet_weight },
          { key: 'average', label: 'Average weight', kind: 'number', value: (challan) => challan.totals.avg_weight },
          { key: 'rate', label: 'Average rate', kind: 'number', value: (challan) => challan.totals.avg_rate },
          { key: 'net', label: 'Kanta net', kind: 'number', value: (challan) => challan.totals.net_weight },
          { key: 'difference', label: 'Difference', kind: 'number', value: (challan) => challan.totals.difference },
          { key: 'status', label: 'Status', value: (challan) => challan.status },
        ]}
        summary={(visible) => {
          const { bags, weight, amount, net, difference } = challanTotals(visible);
          return {
            bags,
            weight,
            amount,
            more: [
              { label: 'Kanta net', value: kg(net) },
              { label: 'Difference', value: kg(difference) },
            ],
          };
        }}
        emptyTitle="No transfer challans yet"
        emptyDescription="Each stock transfer makes one for its truck."
        renderItem={(challan) => {
          const { totals } = challan;
          return (
            <RecordCard
              title={challanNo(challan)}
              subtitle={[formatDate(challan.date), challan.vehicle_no, challan.driver_name].filter(Boolean).join(' · ')}
              badge={
                challan.status === 'ACTIVE'
                  ? { label: 'Active', tone: 'success' }
                  : { label: 'Cancelled', tone: 'danger' }
              }
              fields={[
                { label: 'Book no', value: challan.book_no },
                { label: 'Items', value: itemsOf(challan) },
                { label: 'From', value: sourcesOf(challan) },
                { label: 'To', value: destinationOf(challan) },
                {
                  label: 'Sheet weight',
                  value: `${formatNumber(totals.bags)} bags, ${kg(totals.sheet_weight)}`,
                  emphasis: true,
                },
                {
                  label: 'Average',
                  value: `${kg(totals.avg_weight)} per bag, ${formatCurrency(totals.avg_rate)}/kg`,
                },
                { label: 'Kanta net', value: challan.no_weighbridge ? 'Not weighed' : kg(totals.net_weight) },
                { label: 'Difference', value: kg(totals.difference) },
              ]}
              onPress={() => router.push(`/operations/transfer-challan-report/${challan._id}`)}
            />
          );
        }}
      />
    </Screen>
  );
}
