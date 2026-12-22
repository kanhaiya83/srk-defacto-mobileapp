import { useRouter } from 'expo-router';
import { useState } from 'react';

import { useCancelStockTransfer, useStockTransfers, type StockTransfer } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ActionSheet, Fab, ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Callout } from '@/components/ui/misc';
import { Header, Screen } from '@/components/ui/screen';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { useMasterLookups } from '@/features/operations/lookups';
import { challanNo, challanOf, entryNoOf, ownerOf, placeOf, transferNo } from '@/features/stock/transfer';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useFieldFilters } from '@/hooks/use-field-filters';
import { usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatDate, formatNumber, refId, refLabel } from '@/lib/format';
import { lotRefOf } from '@/lib/lot-no';

/** Every stock entry moved to another place or company. */
export default function StockTransfersScreen() {
  const router = useRouter();
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const dateFilter = useDateRangeFilter({ storageKey: 'stock-transfers', fields: entryDateFields('Transfer date') });
  const list = useStockTransfers({ range: dateFilter.query });
  const [menuFor, setMenuFor] = useState<StockTransfer | null>(null);
  const [cancelling, setCancelling] = useState<StockTransfer | null>(null);
  // The server counts a cancellation as making a new record.
  const mayCancel = can('stock-transfer:create');

  const from = (row: StockTransfer) => placeOf(row.from_location_id, row.from_sub_location_id);
  const to = (row: StockTransfer) => placeOf(row.to_location_id, row.to_sub_location_id);
  // The list has the ids of the goods, not their names.
  const goods = ({ from_stock_ledger_id: entry }: StockTransfer) =>
    `${lookups.commodityName(refId(entry?.commodity_id))} · ${lookups.gradeName(refId(entry?.grade_id))}`;

  const filters = useFieldFilters<StockTransfer>([
    {
      key: 'group',
      label: 'Company group',
      options: lookups.companyGroupOptions,
      of: (row) => [refId(row.from_company_group_id), refId(row.to_company_group_id)],
    },
    {
      key: 'from',
      label: 'From location',
      options: lookups.locationOptions,
      of: (row) => [refId(row.from_location_id)],
    },
    { key: 'to', label: 'To location', options: lookups.locationOptions, of: (row) => [refId(row.to_location_id)] },
    {
      key: 'status',
      label: 'Status',
      options: [
        { value: 'ACTIVE', label: 'Active' },
        { value: 'CANCELLED', label: 'Cancelled' },
      ],
      of: (row) => [row.status],
    },
  ]);

  const openChallan = (row: StockTransfer) => {
    const challan = challanOf(row);
    return challan ? () => router.push(`/operations/transfer-challan-report/${challan._id}`) : undefined;
  };
  const menu = menuFor
    ? [
        ...(openChallan(menuFor)
          ? [
              {
                label: `Open challan ${challanNo(challanOf(menuFor)!)}`,
                icon: 'document-text-outline' as const,
                onPress: openChallan(menuFor)!,
              },
            ]
          : []),
        ...(mayCancel && menuFor.status === 'ACTIVE'
          ? [
              {
                label: 'Cancel transfer',
                icon: 'close-circle-outline' as const,
                tone: 'danger' as const,
                onPress: () => setCancelling(menuFor),
              },
            ]
          : []),
      ]
    : [];
  const hasMenu = (row: StockTransfer) => Boolean(openChallan(row)) || (mayCancel && row.status === 'ACTIVE');

  return (
    <Screen>
      <Header title="Stock Transfers" subtitle="Stock moved between places and companies" />
      <ListBody<StockTransfer>
        items={filters.apply(list.data ?? [])}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(row) => row._id}
        dateFilter={dateFilter}
        fieldFilters={filters}
        noun="transfers"
        searchPlaceholder="Search transfer, entry, place…"
        searchFields={(row) => [
          transferNo(row),
          challanOf(row) && challanNo(challanOf(row)!),
          `#${entryNoOf(row.from_stock_ledger_id)}`,
          lotRefOf(row.from_stock_ledger_id),
          goods(row),
          ownerOf(row.from_company_id, row.from_company_group_id),
          ownerOf(row.to_company_id, row.to_company_group_id),
          from(row),
          to(row),
          row.remarks,
        ]}
        sorts={[
          { key: 'no', label: 'Transfer number', kind: 'number', value: (row) => row.transfer_no },
          { key: 'date', label: 'Date', kind: 'date', value: (row) => row.date },
          { key: 'entry', label: 'Stock entry', value: (row) => entryNoOf(row.from_stock_ledger_id) },
          { key: 'from', label: 'From', value: from },
          { key: 'to', label: 'To', value: to },
          { key: 'challan', label: 'Challan', kind: 'number', value: (row) => challanOf(row)?.challan_no },
          { key: 'bags', label: 'Bags', kind: 'number', value: (row) => row.bags },
          { key: 'weight', label: 'Weight', kind: 'number', value: (row) => row.weight },
          { key: 'updated', label: 'Updated', kind: 'date', value: (row) => row.updatedAt },
        ]}
        summary={(visible) => {
          const active = visible.filter((row) => row.status === 'ACTIVE');
          return active.length
            ? {
                title: 'Moved',
                bags: active.reduce((sum, row) => sum + row.bags, 0),
                weight: active.reduce((sum, row) => sum + row.weight, 0),
              }
            : null;
        }}
        emptyTitle="No transfers yet"
        emptyDescription="Move stock to another warehouse or company with a challan for the truck."
        emptyActionLabel={can('stock-transfer:create') ? 'New transfer' : undefined}
        onEmptyAction={() => router.push('/operations/stock-transfer/form')}
        renderItem={(row) => (
          <RecordCard
            title={transferNo(row)}
            subtitle={[formatDate(row.date), challanOf(row) && `Challan ${challanNo(challanOf(row)!)}`]
              .filter(Boolean)
              .join(' · ')}
            badge={
              row.status === 'ACTIVE' ? { label: 'Active', tone: 'success' } : { label: 'Cancelled', tone: 'danger' }
            }
            badges={
              lotRefOf(row.from_stock_ledger_id)
                ? [{ label: `Old lot ${lotRefOf(row.from_stock_ledger_id)}`, tone: 'warning' }]
                : undefined
            }
            fields={[
              { label: 'Stock entry', value: `#${entryNoOf(row.from_stock_ledger_id)}` },
              { label: 'Goods', value: goods(row) },
              { label: 'From', value: from(row) },
              { label: 'To', value: to(row) },
              { label: 'From company', value: ownerOf(row.from_company_id, row.from_company_group_id) },
              { label: 'To company', value: ownerOf(row.to_company_id, row.to_company_group_id) },
              { label: 'Company group', value: refLabel(row.to_company_group_id, 'group_name') },
              {
                label: 'Moved',
                value: `${formatNumber(row.bags)} bags, ${formatNumber(row.weight)} kg`,
                emphasis: true,
              },
            ]}
            onPress={openChallan(row)}
            onMenu={hasMenu(row) ? () => setMenuFor(row) : undefined}
          />
        )}
      />
      {can('stock-transfer:create') && (
        <Fab label="New transfer" onPress={() => router.push('/operations/stock-transfer/form')} />
      )}
      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor ? transferNo(menuFor) : ''}
        actions={menu}
      />
      {cancelling && <CancelSheet transfer={cancelling} onClose={() => setCancelling(null)} />}
    </Screen>
  );
}

function CancelSheet({ transfer, onClose }: { transfer: StockTransfer; onClose: () => void }) {
  const cancel = useCancelStockTransfer();
  const [reason, setReason] = useState('');
  const submit = async () => {
    try {
      await cancel.mutateAsync({ id: transfer._id, reason });
      toast.success(`${transferNo(transfer)} cancelled`);
      onClose();
    } catch (error) {
      toastApiError(error, 'Could not cancel the transfer');
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Cancel ${transferNo(transfer)}?`}
      footer={
        <>
          <Button label="Keep it" variant="outline" style={{ flex: 1 }} onPress={onClose} />
          <Button
            label="Cancel transfer"
            variant="danger"
            style={{ flex: 2 }}
            loading={cancel.isPending}
            onPress={() => void submit()}
          />
        </>
      }
    >
      <SheetBody>
        <Callout
          tone="warning"
          title="The bags go back where they came from"
          description="The stock entry the transfer made is deleted. This is not possible once its bags have been allocated or dispatched."
        />
        <Field label="Reason">
          <Input value={reason} onChangeText={setReason} multiline placeholder="Optional" />
        </Field>
      </SheetBody>
    </Sheet>
  );
}
