import { useRouter } from 'expo-router';

import { ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Header, Screen } from '@/components/ui/screen';
import { useInwardViews } from '@/features/operations/created-inwards';
import type { InwardView } from '@/features/operations/inward-view';
import { useMasterLookups } from '@/features/operations/lookups';
import { EM_DASH, formatCurrency, formatDate, formatNumber } from '@/lib/format';

/** Every inward, to open its challan report. */
export default function ChallanReportListScreen() {
  const router = useRouter();
  const lookups = useMasterLookups();
  const { listProps } = useInwardViews('challan-report', lookups);

  return (
    <Screen>
      <Header title="Challan Reports" subtitle="Bills, cost and weights of each inward" />
      <ListBody<InwardView>
        {...listProps}
        emptyTitle="No inwards yet"
        emptyDescription="A report is ready as soon as an inward is created."
        renderItem={(view) => (
          <RecordCard
            title={`Inward ${view.inward.entry_no}`}
            subtitle={[`GRN ${view.grn?.grn_id ?? EM_DASH}`, view.wbi?.vehicle_no, formatDate(view.inward.createdAt)]
              .filter(Boolean)
              .join(' · ')}
            fields={[
              { label: 'Company', value: view.company },
              { label: 'Goods', value: `${view.commodity} · ${view.grade}` },
              { label: 'Bags', value: formatNumber(view.bags) },
              { label: 'Weight', value: `${formatNumber(view.weight)} kg` },
              { label: 'Amount', value: formatCurrency(view.amount), emphasis: true },
              { label: 'Bills', value: view.bills.length },
            ]}
            onPress={() => router.push(`/operations/challan-report/${view.inward._id}`)}
          />
        )}
      />
    </Screen>
  );
}
