import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import {
  useOutward,
  useOutwardBillEntries,
  useOutwardWeighBridgeEntries,
  type OutwardBillEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ActionSheet } from '@/components/list-screen';
import { SummaryStrip } from '@/components/summary-strip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Callout, DetailRow, SearchBar } from '@/components/ui/misc';
import { Body, Header, Screen } from '@/components/ui/screen';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useExport } from '@/features/export/use-export';
import { ratio } from '@/features/operations/challan-report';
import { useMasterLookups } from '@/features/operations/lookups';
import { FullBill } from '@/features/outward/bills';
import {
  firmOf,
  outwardExports,
  outwardReport,
  partyOf,
  type OutwardReport,
  type ReportDispatch,
} from '@/features/outward/challan-report';
import { trucksByOutward } from '@/features/outward/outward';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { EM_DASH, formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { searchItems } from '@/lib/list-sort';
import { useTheme } from '@/theme';

const kg = (value: number | null) => (value === null ? EM_DASH : `${formatNumber(value)} kg`);
const rate = (value: number) => `${formatCurrency(value)}/kg`;

/**
 * One outward's challan report: its bills, what its stock cost, the margin and
 * the truck's weight check. The web client's wide tables are here one card per
 * row; the spreadsheets they export to are the same files.
 */
export default function OutwardChallanReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goBack = useGoBack('/operations/outward-challan-report');
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const seesBills = can('outward-bill:read');
  const seesTrucks = can('wbo:read');
  const outward = useOutward(id);
  const bills = useOutwardBillEntries(id, seesBills);
  const trucks = useOutwardWeighBridgeEntries(undefined, seesTrucks);

  const report = useMemo(
    () =>
      outward.data && (bills.data || !seesBills) && (trucks.data || !seesTrucks)
        ? outwardReport(outward.data, bills.data ?? [], trucksByOutward(trucks.data).get(id), lookups)
        : null,
    [outward.data, bills.data, trucks.data, seesBills, seesTrucks, lookups, id]
  );

  if (report) return <Report report={report} seesBills={seesBills} seesTrucks={seesTrucks} goBack={goBack} />;
  const failed = [outward, bills, trucks].find((query) => query.isError);
  return (
    <Screen>
      <Header title="Outward challan report" onBack={goBack} />
      {failed ? (
        <ErrorState message={getErrorMessage(failed.error)} onRetry={() => void failed.refetch()} />
      ) : (
        <Loading label="Loading report…" />
      )}
    </Screen>
  );
}

function Report({
  report,
  seesBills,
  seesTrucks,
  goBack,
}: {
  report: OutwardReport;
  seesBills: boolean;
  seesTrucks: boolean;
  goBack: () => void;
}) {
  const theme = useTheme();
  const { outward, bills, truck, dispatches, sent, totals, weights } = report;
  const { busy, excel } = useExport();
  const [billQuery, setBillQuery] = useState('');
  const [stockQuery, setStockQuery] = useState('');
  const [open, setOpen] = useState<OutwardBillEntry | null>(null);
  const [exporting, setExporting] = useState(false);

  const exports = outwardExports(report);
  const foundBills = searchItems(bills, billQuery, (bill) => [bill.bill_no, firmOf(bill), partyOf(bill), bill.eway_no]);
  const foundStock = searchItems(dispatches, stockQuery, (row) => [
    row.entryNo,
    row.commodity,
    row.grade,
    row.bagType,
    row.location,
  ]);
  const none = (text: string) => (
    <Text variant="caption" tone="muted">
      {text}
    </Text>
  );

  return (
    <Screen>
      <Header
        title={`Outward ${report.number}`}
        subtitle={[report.buyer, truck?.vehicle_no || 'No vehicle'].join(' · ')}
        onBack={goBack}
      />
      <Body>
        <Card>
          {seesTrucks && (
            <Badge
              label={truck ? 'WBO linked' : 'No WBO'}
              tone={truck ? 'success' : 'warning'}
              style={{ marginBottom: theme.spacing.md }}
            />
          )}
          <DetailRow label="Buyer" value={report.buyer} emphasis />
          <DetailRow label="Date" value={formatDate(outward.date)} />
          <DetailRow label="Company group" value={report.group} />
          <DetailRow label="Commodities" value={report.commodities} />
          <DetailRow label="Bags dispatched" value={formatNumber(sent.bags)} />
          <DetailRow label="Vehicle" value={truck?.vehicle_no} />
          <DetailRow label="Driver" value={truck?.driver_name} />
        </Card>

        {!seesBills && (
          <Callout
            tone="warning"
            title="Bills are left out"
            description="Your role cannot see outward bills, so this report shows no sale or margin."
          />
        )}
        <Button
          label="Export to Excel"
          icon="download-outline"
          fullWidth
          loading={busy}
          onPress={() => setExporting(true)}
        />

        {seesBills && (
          <View style={{ gap: theme.spacing.md }}>
            <SectionHeader title={`Bills (${bills.length})`} />
            {bills.length > 0 && (
              <SummaryStrip
                title="All bills, before GST"
                bags={totals.total_bags}
                weight={totals.bill_weight}
                amount={totals.amount_before_gst}
              />
            )}
            {bills.length > 3 && <SearchBar value={billQuery} onChange={setBillQuery} placeholder="Search bills…" />}
            {foundBills.map((bill) => (
              <BillFigures key={bill._id} bill={bill} onOpen={() => setOpen(bill)} />
            ))}
            {foundBills.length === 0 && none(bills.length ? 'No matching bills.' : 'No bills for this outward yet.')}
          </View>
        )}

        <View style={{ gap: theme.spacing.md }}>
          <SectionHeader title={`Stock sent (${dispatches.length})`} />
          <SummaryStrip title="All stock, at cost" bags={sent.bags} weight={sent.weight} amount={sent.cost} />
          {dispatches.length > 3 && (
            <SearchBar value={stockQuery} onChange={setStockQuery} placeholder="Search stock…" />
          )}
          {foundStock.map((row) => (
            <DispatchFigures key={row.key} row={row} />
          ))}
          {foundStock.length === 0 && none('No matching stock.')}
        </View>

        {seesBills && bills.length > 0 && (
          <Card>
            <SectionHeader title="Bill totals" />
            <DetailRow label="Amount" value={formatCurrency(totals.amount)} />
            <DetailRow label="Before GST" value={formatCurrency(totals.amount_before_gst)} />
            <DetailRow label="CGST" value={formatCurrency(totals.cgst)} />
            <DetailRow label="SGST" value={formatCurrency(totals.sgst)} />
            <DetailRow label="IGST" value={formatCurrency(totals.igst)} />
            <DetailRow label="After GST" value={formatCurrency(totals.amount_after_gst)} />
            <DetailRow label="Discount" value={formatCurrency(totals.discount)} />
            <DetailRow label="Net amount" value={formatCurrency(totals.net_amount)} emphasis />
          </Card>
        )}

        <Card>
          <SectionHeader title="Cost summary" />
          <DetailRow label="Dispatched bags" value={formatNumber(sent.bags)} />
          <DetailRow label="Dispatched weight" value={kg(sent.weight)} />
          <DetailRow label="Cost of the stock" value={formatCurrency(sent.cost)} />
          {seesBills && (
            <>
              <DetailRow label="Sale, before GST, less discount" value={formatCurrency(report.saleValue)} />
              <DetailRow
                label="Margin"
                value={report.margin === null ? 'Nothing billed yet' : formatCurrency(report.margin)}
                tone={(report.margin ?? 0) < 0 ? 'danger' : 'default'}
                emphasis={(report.margin ?? 0) >= 0}
              />
            </>
          )}
        </Card>

        <Card>
          <SectionHeader title="Weight check" caption="The loaded truck against the bills" />
          <DetailRow label="Bada kata weight" value={weights.gross === null ? 'Not weighed yet' : kg(weights.gross)} />
          <DetailRow label="Less bardana" value={kg(weights.bags)} />
          <DetailRow label="Kata net weight" value={kg(weights.net)} />
          {seesBills && (
            <>
              <DetailRow label="Billed weight" value={kg(weights.billed)} />
              <DetailRow
                label="Difference"
                value={kg(weights.difference)}
                tone={(weights.difference ?? 0) < 0 ? 'danger' : 'default'}
                emphasis={(weights.difference ?? 0) >= 0}
              />
            </>
          )}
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
                name: `outward-${outward.outward_no}`,
                sheets: Object.entries(exports).map(([name, make]) => ({ name, section: make().sheets[0].section })),
              })),
          },
        ]}
      />
      {open && (
        <Sheet open onClose={() => setOpen(null)} title={`Bill ${open.bill_no}`} subtitle={partyOf(open)}>
          <SheetBody>
            <FullBill bill={open} />
          </SheetBody>
        </Sheet>
      )}
    </Screen>
  );
}

function BillFigures({ bill, onOpen }: { bill: OutwardBillEntry; onOpen: () => void }) {
  const theme = useTheme();
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" accessibilityRole="header">
            Bill {bill.bill_no}
          </Text>
          <Text variant="caption" tone="muted">
            {partyOf(bill)} · {formatDate(bill.bill_date)}
          </Text>
          <Text variant="caption" tone="muted">
            {firmOf(bill)}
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
          label="Amount"
          value={`${formatCurrency(bill.amount)} (${rate(ratio(bill.amount, bill.bill_weight))})`}
        />
        <DetailRow label="Before GST" value={formatCurrency(bill.amount_before_gst)} />
        <DetailRow label="After GST" value={formatCurrency(bill.amount_after_gst)} />
        <DetailRow label="Discount" value={formatCurrency(bill.discount)} />
        <DetailRow label="Net amount" value={formatCurrency(bill.net_amount)} emphasis />
      </View>
    </Card>
  );
}

function DispatchFigures({ row }: { row: ReportDispatch }) {
  const theme = useTheme();
  return (
    <Card>
      <View style={{ gap: 2 }}>
        <Text variant="bodyStrong" accessibilityRole="header">
          #{row.entryNo} · {row.commodity} · {row.grade}
        </Text>
        <Text variant="caption" tone="muted">
          {row.source} · {row.bagType}
        </Text>
        <Text variant="caption" tone="muted">
          {row.location}
        </Text>
      </View>
      <View style={{ marginTop: theme.spacing.sm }}>
        <DetailRow
          label="Quantity"
          value={`${formatNumber(row.bags)} bags, ${kg(row.weight)} (${kg(ratio(row.weight, row.bags))} each)`}
        />
        <DetailRow label="Cost" value={`${formatCurrency(row.cost)} (${rate(row.costRate)})`} emphasis />
      </View>
    </Card>
  );
}
