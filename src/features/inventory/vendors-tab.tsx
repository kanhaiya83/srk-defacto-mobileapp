import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { vendorExcel } from './exports';
import { fmtCurrency, resolveLocation, resolveName, type LookupMaps } from './helpers';
import { currentFy, periodLabel, periodRange, recentFys, type Period } from './period';
import { useUnits } from './use-units';
import { fyLabel, useVendorReport, type Qty } from '@/api/inventory-reports-api';
import { getErrorMessage } from '@/api/request';
import { PagedCards } from '@/components/paged-cards';
import { RecordCard } from '@/components/record-card';
import { SummaryStrip } from '@/components/summary-strip';
import { DateField } from '@/components/ui/date-field';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Field } from '@/components/ui/field';
import { Segmented } from '@/components/ui/misc';
import { Select } from '@/components/ui/select';
import { Text } from '@/components/ui/text';
import { ExportButton } from '@/features/export/export-button';
import { formatDate, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

type Report = 'suppliers' | 'supplier-entries' | 'buyers' | 'buyer-entries';

const sum = (list: Qty[]): Qty =>
  list.reduce(
    (total, qty) => ({
      bags: total.bags + qty.bags,
      weight: total.weight + qty.weight,
      amount: total.amount + qty.amount,
    }),
    { bags: 0, weight: 0, amount: 0 }
  );

/**
 * What each supplier sent and where it is now, and what went out to each buyer.
 * A stock row billed by two suppliers is shared between them by bags.
 */
export function VendorsTab({ maps }: { maps: LookupMaps }) {
  const theme = useTheme();
  const { weight } = useUnits();
  const [period, setPeriod] = useState<Period>({ key: `fy:${currentFy()}`, from: '', to: '' });
  const [vendor, setVendor] = useState('');
  const [view, setView] = useState<Report>('suppliers');
  const range = periodRange(period);
  const { data, error, isFetching, refetch } = useVendorReport({
    from: range.from || undefined,
    to: range.to || undefined,
  });

  const vendors = useMemo(() => {
    const names = new Map(
      [...(data?.suppliers ?? []), ...(data?.buyers ?? [])].map((v) => [v.vendor_id, v.vendor_name])
    );
    return Array.from(names, ([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [data]);
  const pick = <T extends { vendor_id: string }>(list: T[] | undefined) =>
    (list ?? []).filter((item) => !vendor || item.vendor_id === vendor);
  const suppliers = pick(data?.suppliers);
  const supplierEntries = pick(data?.supplier_entries);
  const buyers = pick(data?.buyers);
  const buyerEntries = pick(data?.buyer_entries);

  const qty = (value: Qty) => `${formatNumber(value.bags)} bags, ${weight(value.weight)}`;
  const goodsOf = (item: { commodity_id: string; grade_id: string }) =>
    `${resolveName(item.commodity_id, maps.commodity)} · ${resolveName(item.grade_id, maps.grade)}`;
  const show = (next: Report, id: string) => {
    setVendor(id);
    setView(next);
  };

  return (
    <View style={{ gap: theme.spacing.lg }}>
      <View style={{ gap: theme.spacing.md }}>
        <Field label="Period">
          <Select
            value={period.key}
            options={[
              ...recentFys().map((year) => ({ value: `fy:${year}`, label: fyLabel(year) })),
              { value: 'all', label: 'All time' },
              { value: 'custom', label: 'Custom dates' },
            ]}
            onChange={(key) => setPeriod({ ...period, key })}
            title="Period"
          />
        </Field>
        {period.key === 'custom' && (
          <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
            <Field label="From" style={{ flex: 1 }}>
              <DateField
                value={period.from}
                max={period.to || undefined}
                onChange={(from) => setPeriod({ ...period, from })}
              />
            </Field>
            <Field label="To" style={{ flex: 1 }}>
              <DateField
                value={period.to}
                min={period.from || undefined}
                onChange={(to) => setPeriod({ ...period, to })}
              />
            </Field>
          </View>
        )}
        <Field label="Vendor">
          <Select
            value={vendor}
            options={vendors}
            onChange={setVendor}
            title="Vendor"
            placeholder="All vendors"
            clearable
          />
        </Field>
        <Text variant="caption" tone="muted">
          Suppliers go by the GRN date, buyers by the outward date. Bags moved to another entry count as transferred.
        </Text>
        <View style={{ alignItems: 'flex-start' }}>
          <ExportButton
            what="vendor report"
            disabled={!data || isFetching}
            excel={() => vendorExcel({ suppliers, supplierEntries, buyers, buyerEntries }, maps, periodLabel(period))}
          />
        </View>
      </View>

      {!data ? (
        error ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (
          <Loading label="Loading report…" />
        )
      ) : (
        <>
          <Segmented<Report>
            value={view}
            onChange={setView}
            options={[
              { value: 'suppliers', label: 'Suppliers', count: suppliers.length },
              { value: 'supplier-entries', label: 'Supplier entries', count: supplierEntries.length },
              { value: 'buyers', label: 'Buyers', count: buyers.length },
              { value: 'buyer-entries', label: 'Buyer entries', count: buyerEntries.length },
            ]}
          />
          {view === 'suppliers' && (
            <PagedCards
              key="suppliers"
              items={suppliers}
              keyOf={(supplier) => supplier.vendor_id}
              empty="No supplier bills in this period."
              placeholder="Search supplier…"
              searchFields={(supplier) => [supplier.vendor_name]}
              summary={(found) => (
                <>
                  <SummaryStrip title="Received" {...sum(found.map((s) => s.received))} formatWeight={weight} />
                  <SummaryStrip title="In stock" {...sum(found.map((s) => s.in_stock))} formatWeight={weight} />
                </>
              )}
              render={(s) => (
                <RecordCard
                  title={s.vendor_name}
                  subtitle={[
                    `${s.bills.count} ${s.bills.count === 1 ? 'bill' : 'bills'}`,
                    s.bills.pending_count > 0 && `${s.bills.pending_count} without an inward`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  fields={[
                    { label: 'In stock', value: qty(s.in_stock), emphasis: true },
                    { label: 'Received', value: qty(s.received) },
                    { label: 'Into lots', value: qty(s.consumed) },
                    { label: 'Dispatched', value: qty(s.dispatched) },
                    { label: 'Transferred', value: qty(s.transferred) },
                    { label: 'Reserved', value: qty(s.reserved) },
                    { label: 'Bills, net', value: fmtCurrency(s.bills.net_amount) },
                    { label: 'GST', value: fmtCurrency(s.bills.gst) },
                    { label: 'Cost received', value: fmtCurrency(s.received.amount) },
                    { label: 'Cost in stock', value: fmtCurrency(s.in_stock.amount) },
                  ]}
                  onPress={() => show('supplier-entries', s.vendor_id)}
                />
              )}
            />
          )}
          {view === 'supplier-entries' && (
            <PagedCards
              key="supplier-entries"
              items={supplierEntries}
              keyOf={(e) => `${e.vendor_id}:${e.stock_ledger_id}`}
              empty="No inward stock for this selection."
              placeholder="Search GRN, bill, entry, grade…"
              searchFields={(e) => [
                e.vendor_name,
                `GRN ${e.grn_id}`,
                `#${e.entry_no}`,
                e.vehicle_no,
                ...e.bill_nos,
                goodsOf(e),
              ]}
              summary={(found) => (
                <SummaryStrip
                  title="Received"
                  bags={found.reduce((total, e) => total + e.received_bags, 0)}
                  weight={found.reduce((total, e) => total + e.received_weight, 0)}
                  amount={found.reduce((total, e) => total + e.amount, 0)}
                  formatWeight={weight}
                />
              )}
              render={(e) => (
                <RecordCard
                  title={`#${e.entry_no} · ${goodsOf(e)}`}
                  subtitle={[
                    e.vendor_name,
                    e.share < 1 && `${Math.round(e.share * 100)}% of the entry`,
                    `GRN ${e.grn_id}`,
                    formatDate(e.grn_date),
                    e.vehicle_no,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  fields={[
                    {
                      label: 'In stock',
                      value: `${formatNumber(e.in_stock_bags)} bags, ${weight(e.in_stock_weight)}`,
                      emphasis: true,
                    },
                    { label: 'Received', value: `${formatNumber(e.received_bags)} bags, ${weight(e.received_weight)}` },
                    { label: 'Into lots', value: `${formatNumber(e.consumed_bags)} bags` },
                    { label: 'Dispatched', value: `${formatNumber(e.dispatched_bags)} bags` },
                    { label: 'Transferred', value: `${formatNumber(e.transferred_bags)} bags` },
                    { label: 'Amount', value: fmtCurrency(e.amount) },
                    { label: 'Bill', value: e.bill_nos.join(', ') },
                    { label: 'Company', value: resolveName(e.company_id, maps.company) },
                    { label: 'Location', value: resolveLocation(e.location_id, e.sub_location_id, maps) },
                  ]}
                />
              )}
            />
          )}
          {view === 'buyers' && (
            <PagedCards
              key="buyers"
              items={buyers}
              keyOf={(buyer) => buyer.vendor_id}
              empty="No outwards in this period."
              placeholder="Search buyer…"
              searchFields={(buyer) => [buyer.vendor_name]}
              summary={(found) => (
                <SummaryStrip
                  title="Dispatched, at cost"
                  {...sum(found.map((buyer) => buyer.dispatched))}
                  formatWeight={weight}
                />
              )}
              render={(b) => (
                <RecordCard
                  title={b.vendor_name}
                  subtitle={`${b.outwards} ${b.outwards === 1 ? 'outward' : 'outwards'}`}
                  fields={[
                    { label: 'Dispatched', value: qty(b.dispatched), emphasis: true },
                    { label: 'What the stock cost', value: fmtCurrency(b.dispatched.amount) },
                    { label: 'Sale bills', value: b.bills.count },
                    { label: 'Bills, net', value: fmtCurrency(b.bills.net_amount) },
                  ]}
                  onPress={() => show('buyer-entries', b.vendor_id)}
                />
              )}
            />
          )}
          {view === 'buyer-entries' && (
            <PagedCards
              key="buyer-entries"
              items={buyerEntries}
              keyOf={(e, index) => `${e.outward_id}:${e.stock_ledger_id}:${index}`}
              empty="No dispatches for this selection."
              placeholder="Search outward, entry, grade…"
              searchFields={(e) => [e.vendor_name, `Outward ${e.outward_no}`, `#${e.entry_no}`, goodsOf(e)]}
              summary={(found) => (
                <SummaryStrip
                  title="Dispatched, at cost"
                  bags={found.reduce((total, e) => total + e.bags, 0)}
                  weight={found.reduce((total, e) => total + e.weight, 0)}
                  amount={found.reduce((total, e) => total + e.cost_amount, 0)}
                  formatWeight={weight}
                />
              )}
              render={(e) => (
                <RecordCard
                  title={`Outward #${e.outward_no}`}
                  subtitle={`${e.vendor_name} · ${formatDate(e.date)}`}
                  fields={[
                    { label: 'Goods', value: `#${e.entry_no} · ${goodsOf(e)}` },
                    { label: 'Company', value: resolveName(e.company_id, maps.company) },
                    { label: 'Dispatched', value: `${formatNumber(e.bags)} bags, ${weight(e.weight)}`, emphasis: true },
                    { label: 'What the stock cost', value: fmtCurrency(e.cost_amount) },
                  ]}
                />
              )}
            />
          )}
        </>
      )}
    </View>
  );
}
