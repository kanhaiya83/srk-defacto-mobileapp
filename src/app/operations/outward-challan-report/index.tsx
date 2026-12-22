import { useRouter } from 'expo-router';
import { useMemo } from 'react';

import {
  useOutwardBillEntries,
  useOutwards,
  useOutwardWeighBridgeEntries,
  type OutwardBillEntry,
  type OutwardEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Header, Screen } from '@/components/ui/screen';
import { useMasterLookups } from '@/features/operations/lookups';
import { trucksByOutward } from '@/features/outward/outward';
import { billSums } from '@/features/outward/outward-bill';
import { commodityNames } from '@/features/outward/sale-order';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useFieldFilters } from '@/hooks/use-field-filters';
import { usePermissions } from '@/hooks/use-permissions';
import { formatCurrency, formatDate, formatNumber, refId, refLabel } from '@/lib/format';

const buyerOf = (outward: OutwardEntry) => refLabel(outward.vendor_id, 'vendor_name');
const groupOf = (outward: OutwardEntry) => refLabel(outward.company_group_id, 'group_name');

/** Every outward, to open its challan report. */
export default function OutwardChallanReportListScreen() {
  const router = useRouter();
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const seesBills = can('outward-bill:read');
  const dateFilter = useDateRangeFilter({
    storageKey: 'outward-challan-report',
    fields: entryDateFields('Outward date'),
  });
  const list = useOutwards(dateFilter.query);
  const trucks = trucksByOutward(useOutwardWeighBridgeEntries(undefined, can('wbo:read')).data);
  const { data: bills } = useOutwardBillEntries(undefined, seesBills);

  const billed = useMemo(() => {
    const map = new Map<string, OutwardBillEntry[]>();
    for (const bill of bills ?? []) {
      const id = refId(bill.outward_id);
      map.set(id, [...(map.get(id) ?? []), bill]);
    }
    return map;
  }, [bills]);
  const billsOf = (outward: OutwardEntry) => billed.get(outward._id) ?? [];
  const netOf = (outward: OutwardEntry) => billSums(billsOf(outward)).net;

  const { vendorOptions, companyGroupOptions, commodityOptions } = lookups;
  const fields = useMemo(
    () => [
      {
        key: 'vendor',
        label: 'Buyer',
        options: vendorOptions,
        of: (outward: OutwardEntry) => [refId(outward.vendor_id)],
      },
      {
        key: 'group',
        label: 'Company group',
        options: companyGroupOptions,
        of: (outward: OutwardEntry) => [refId(outward.company_group_id)],
      },
      {
        key: 'commodity',
        label: 'Commodity',
        options: commodityOptions,
        of: (outward: OutwardEntry) => (outward.commodities ?? []).map((commodity) => commodity._id),
      },
    ],
    [vendorOptions, companyGroupOptions, commodityOptions]
  );
  const fieldFilters = useFieldFilters<OutwardEntry>(fields);

  return (
    <Screen>
      <Header title="Outward Challan Reports" subtitle="Bills, cost and weights of each outward" />
      <ListBody<OutwardEntry>
        items={list.data ?? []}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(outward) => outward._id}
        dateFilter={dateFilter}
        fieldFilters={fieldFilters}
        noun="outwards"
        searchPlaceholder="Search outward, vehicle, bill…"
        searchFields={(outward) => [
          `#${outward.outward_no}`,
          buyerOf(outward),
          trucks.get(outward._id)?.vehicle_no,
          commodityNames(outward),
          ...billsOf(outward).map((bill) => bill.bill_no),
        ]}
        sorts={[
          { key: 'created', label: 'Created', kind: 'date', value: (outward) => outward.createdAt },
          { key: 'no', label: 'Outward number', kind: 'number', value: (outward) => outward.outward_no },
          { key: 'date', label: 'Date', kind: 'date', value: (outward) => outward.date },
          { key: 'buyer', label: 'Buyer', value: buyerOf },
          { key: 'group', label: 'Company group', value: groupOf },
          { key: 'vehicle', label: 'Vehicle', value: (outward) => trucks.get(outward._id)?.vehicle_no ?? null },
          { key: 'commodities', label: 'Commodities', value: commodityNames },
          { key: 'bags', label: 'Bags', kind: 'number', value: (outward) => outward.total_bags },
          { key: 'weight', label: 'Weight', kind: 'number', value: (outward) => outward.total_weight },
          ...(seesBills
            ? [
                {
                  key: 'bills',
                  label: 'Bills',
                  kind: 'number' as const,
                  value: (outward: OutwardEntry) => billsOf(outward).length,
                },
                { key: 'net', label: 'Net amount', kind: 'number' as const, value: netOf },
              ]
            : []),
        ]}
        emptyTitle="No outwards yet"
        emptyDescription="A report is ready as soon as an outward is created."
        renderItem={(outward) => (
          <RecordCard
            title={`Outward #${outward.outward_no}`}
            subtitle={[buyerOf(outward), trucks.get(outward._id)?.vehicle_no, formatDate(outward.date)]
              .filter(Boolean)
              .join(' · ')}
            fields={[
              { label: 'Company group', value: groupOf(outward) },
              { label: 'Commodities', value: commodityNames(outward) },
              { label: 'Bags', value: formatNumber(outward.total_bags) },
              { label: 'Weight', value: `${formatNumber(outward.total_weight)} kg` },
              ...(seesBills
                ? [
                    { label: 'Net amount', value: formatCurrency(netOf(outward)), emphasis: true },
                    { label: 'Bills', value: billsOf(outward).length },
                  ]
                : []),
            ]}
            onPress={() => router.push(`/operations/outward-challan-report/${outward._id}`)}
          />
        )}
      />
    </Screen>
  );
}
