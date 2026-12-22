import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { useInwardEntries, useInwardWeighBridgeEntries } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ActionSheet } from '@/components/list-screen';
import { SummaryStrip } from '@/components/summary-strip';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, Loading } from '@/components/ui/feedback';
import { DetailRow, SearchBar } from '@/components/ui/misc';
import { Body, Header, Screen } from '@/components/ui/screen';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useExport } from '@/features/export/use-export';
import { BillDetails } from '@/features/operations/bill-details';
import {
  challanExports,
  challanReport,
  payableOf,
  ratio,
  type ChallanReport,
} from '@/features/operations/challan-report';
import { billCompany, inwardView, type InwardBill } from '@/features/operations/inward-view';
import { useGrnDocument } from '@/features/operations/grn-print';
import { useMasterLookups, type MasterLookups } from '@/features/operations/lookups';
import { PrintButtons } from '@/features/print/print-buttons';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { searchItems } from '@/lib/list-sort';
import { useTheme } from '@/theme';

const kg = (value: number) => `${formatNumber(value)} kg`;
const rate = (value: number) => `${formatCurrency(value)}/kg`;

/**
 * One inward's challan report: its bills with their cost at each stage, and
 * the truck's weight check. The web client's wide tables are here one card per
 * bill; the spreadsheets they export to are the same files.
 */
export default function ChallanReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goBack = useGoBack('/operations/challan-report');
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const inwards = useInwardEntries();
  const wbis = useInwardWeighBridgeEntries(null, can('wbi:read'));

  const report = useMemo(() => {
    const inward = inwards.data?.find((item) => item._id === id);
    return inward && challanReport(inwardView(inward, wbis.data, lookups), inwards.data!, lookups);
  }, [inwards.data, wbis.data, lookups, id]);

  if (!report || wbis.isLoading) {
    return (
      <Screen>
        <Header title="Challan report" onBack={goBack} />
        {inwards.isLoading || wbis.isLoading ? (
          <Loading label="Loading report…" />
        ) : inwards.isError ? (
          <ErrorState message={getErrorMessage(inwards.error)} onRetry={() => void inwards.refetch()} />
        ) : (
          <EmptyState
            icon="document-text-outline"
            title="Report not found"
            description="This inward no longer exists."
          />
        )}
      </Screen>
    );
  }
  return <Report report={report} lookups={lookups} goBack={goBack} />;
}

function Report({ report, lookups, goBack }: { report: ChallanReport; lookups: MasterLookups; goBack: () => void }) {
  const theme = useTheme();
  const { can } = usePermissions();
  const { view, totals, weights } = report;
  const { bills, grn, wbi } = view;
  const grnDocumentOf = useGrnDocument(lookups, wbi && [wbi]);
  const { busy, excel } = useExport();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<InwardBill | null>(null);
  const [exporting, setExporting] = useState(false);

  const exports = challanExports(report, lookups);
  const found = searchItems(bills, query, (bill) => [
    bill.bill_no,
    billCompany(bill, lookups),
    lookups.vendorName(bill.party_id),
    bill.eway_no,
    formatDate(bill.bill_date),
  ]);

  return (
    <Screen>
      <Header
        title={`Inward ${report.number}`}
        subtitle={[report.grnLabel, wbi?.vehicle_no || 'No vehicle'].join(' · ')}
        onBack={goBack}
      />
      <Body>
        <Card>
          <DetailRow label="Company" value={view.company} emphasis />
          <DetailRow label="Goods" value={`${view.commodity} · ${view.grade}`} />
          <DetailRow label="Bag type" value={view.bagType} />
          <DetailRow label="Source" value={report.source} />
          <DetailRow label="Location" value={report.place} />
        </Card>

        <View style={{ gap: theme.spacing.md }}>
          <Button
            label="Export to Excel"
            icon="download-outline"
            fullWidth
            loading={busy}
            onPress={() => setExporting(true)}
          />
          {grn && can('grn:read') && <PrintButtons make={() => grnDocumentOf(grn)} what="GRN" />}
        </View>

        <SummaryStrip
          title="All bills, cost before GST"
          bags={totals.total_bags}
          weight={totals.bill_weight}
          amount={totals.amount_before_gst}
        />

        <View style={{ gap: theme.spacing.md }}>
          <SectionHeader title={`Bills (${bills.length})`} caption="The part of each bill that came into this inward" />
          {bills.length > 3 && <SearchBar value={query} onChange={setQuery} placeholder="Search bills…" />}
          {found.map((bill) => (
            <BillFigures key={bill._id} bill={bill} lookups={lookups} onOpen={() => setOpen(bill)} />
          ))}
          {found.length === 0 && (
            <Text variant="caption" tone="muted">
              No matching bills.
            </Text>
          )}
        </View>

        <Card>
          <SectionHeader title="Totals" />
          <DetailRow label="Bags" value={formatNumber(totals.total_bags)} />
          <DetailRow label="Weight" value={kg(totals.bill_weight)} />
          <DetailRow label="Average weight" value={`${kg(ratio(totals.bill_weight, totals.total_bags))} per bag`} />
          <DetailRow label="CGST" value={formatCurrency(totals.cgst)} />
          <DetailRow label="SGST" value={formatCurrency(totals.sgst)} />
          <DetailRow label="IGST" value={formatCurrency(totals.igst)} />
          <DetailRow label="Discount" value={formatCurrency(totals.discount)} />
          <DetailRow label="Net amount" value={formatCurrency(totals.net_amount)} emphasis />
          <DetailRow label="Payable" value={formatCurrency(payableOf(totals))} />
        </Card>

        <Card>
          <SectionHeader title="Cost summary" />
          {(
            [
              ['Before expenses', totals.amount],
              ['With expenses', totals.amount_before_gst],
              ['After GST', totals.amount_after_gst],
            ] as const
          ).map(([label, amount]) => (
            <DetailRow key={label} label={label}>
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <Text variant="bodyStrong" numeric>
                  {formatCurrency(amount)}
                </Text>
                <Text variant="caption" tone="muted" numeric>
                  {rate(ratio(amount, totals.bill_weight))}
                </Text>
              </View>
            </DetailRow>
          ))}
        </Card>

        <Card>
          <SectionHeader title="Weight check" caption="For the whole truck, over every bill on its GRN" />
          <DetailRow label="Bada kata weight" value={kg(weights.gross)} />
          <DetailRow label="Less bardana" value={kg(weights.bags)} />
          <DetailRow label="Kata net weight" value={kg(weights.net)} />
          <DetailRow label="Billed weight" value={kg(weights.billed)} />
          <DetailRow
            label="Difference"
            value={wbi?.no_weighbridge ? 'Not weighed' : kg(weights.difference)}
            tone={weights.difference < 0 ? 'danger' : 'default'}
            emphasis={weights.difference >= 0}
          />
          <DetailRow label="Vehicle" value={wbi?.vehicle_no} />
        </Card>
      </Body>

      <ActionSheet
        open={exporting}
        onClose={() => setExporting(false)}
        title="Export to Excel"
        actions={[
          ...Object.entries(exports).map(([label, make]) => ({
            label,
            icon: 'document-outline' as const,
            onPress: () => void excel(make),
          })),
          {
            label: 'All four in one file',
            icon: 'documents-outline',
            onPress: () =>
              void excel(() => ({
                name: `Challan-${report.number}`,
                sheets: Object.entries(exports).map(([name, make]) => ({ name, section: make().sheets[0].section })),
              })),
          },
        ]}
      />
      {open && (
        <Sheet
          open
          onClose={() => setOpen(null)}
          title={`Bill ${open.bill_no}`}
          subtitle={lookups.vendorName(open.party_id)}
        >
          <SheetBody>
            <BillDetails bill={open._fullBill ?? open} lookups={lookups} />
          </SheetBody>
        </Sheet>
      )}
    </Screen>
  );
}

/** One bill's row of the web client's report. */
function BillFigures({ bill, lookups, onOpen }: { bill: InwardBill; lookups: MasterLookups; onOpen: () => void }) {
  const theme = useTheme();
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" accessibilityRole="header">
            Bill {bill.bill_no}
          </Text>
          <Text variant="caption" tone="muted">
            {lookups.vendorName(bill.party_id)} · {formatDate(bill.bill_date)}
          </Text>
          <Text variant="caption" tone="muted">
            {billCompany(bill, lookups)}
            {bill.eway_no ? ` · E-way ${bill.eway_no}` : ''}
          </Text>
        </View>
        <Button
          label="Full bill"
          accessibilityLabel={`Full details of bill ${bill.bill_no}`}
          variant="outline"
          size="sm"
          onPress={onOpen}
        />
      </View>
      <View style={{ marginTop: theme.spacing.sm }}>
        <DetailRow
          label="Quantity"
          value={`${formatNumber(bill.total_bags)} bags, ${kg(bill.bill_weight)} (${kg(ratio(bill.bill_weight, bill.total_bags))} each)`}
        />
        <DetailRow
          label="Before expenses"
          value={`${formatCurrency(bill.amount)} (${rate(ratio(bill.amount, bill.bill_weight))})`}
        />
        <DetailRow
          label="With expenses"
          value={`${formatCurrency(bill.amount_before_gst)} (${rate(ratio(bill.amount_before_gst, bill.bill_weight))})`}
        />
        <DetailRow label="After GST" value={formatCurrency(bill.amount_after_gst)} />
        <DetailRow label="Discount" value={formatCurrency(bill.discount)} />
        <DetailRow label="Net amount" value={formatCurrency(bill.net_amount)} emphasis />
      </View>
    </Card>
  );
}
