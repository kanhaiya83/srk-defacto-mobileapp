import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import {
  useCreatePreOutward,
  usePreOutward,
  useSaleOrders,
  useStockLedgerAll,
  useUpdatePreOutward,
  type PreOutward,
  type SaleOrder,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { TallyBar } from '@/components/tally-bar';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { Callout } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { Select } from '@/components/ui/select';
import { toast } from '@/components/ui/toast';
import { MasterSelect } from '@/features/masters/master-select';
import { useMasterLookups } from '@/features/operations/lookups';
import { OrderCard } from '@/features/outward/order-card';
import { preOutwardRows, sentByEntry, stockFor } from '@/features/outward/pre-outward';
import { gradeFills, orderOption } from '@/features/outward/sale-order';
import { RowList } from '@/features/stock/row-list';
import { ledgerSources, takenByEntry, takeProblem, valueOf, without } from '@/features/stock/rows';
import { useStockFilters } from '@/features/stock/stock-filters';
import { StockPicker } from '@/features/stock/stock-picker';
import { useDefaultGroup } from '@/features/stock/use-default-group';
import { useStockRows } from '@/features/stock/use-stock-rows';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useFormState } from '@/hooks/use-form-state';
import { useFreshRecord } from '@/hooks/use-fresh-record';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatNumber, refId, today } from '@/lib/format';
import { isDayBefore, istDayOf } from '@/lib/ist-date';
import { useTheme } from '@/theme';

/** Reserves stock for a sale order, so it can be sent. New or existing; `?orderId=` starts it for an order. */
export default function PreOutwardFormRoute() {
  const { id, orderId } = useLocalSearchParams<{ id?: string; orderId?: string }>();
  const existing = usePreOutward(id ?? '');
  const preOutward = useFreshRecord(existing, Boolean(id));
  if (!id || preOutward) return <PreOutwardForm key={id ?? 'new'} preOutward={preOutward} orderId={orderId} />;
  return (
    <Screen>
      <Header title="Pre-outward" />
      {existing.isError ? (
        <ErrorState message={getErrorMessage(existing.error)} onRetry={() => void existing.refetch()} />
      ) : (
        <Loading label="Loading pre-outward…" />
      )}
    </Screen>
  );
}

function PreOutwardForm({ preOutward, orderId }: { preOutward?: PreOutward; orderId?: string }) {
  const theme = useTheme();
  const router = useRouter();
  const goBack = useGoBack('/operations/preoutward');
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const create = useCreatePreOutward();
  const update = useUpdatePreOutward();
  const isNew = !preOutward;

  const {
    values: form,
    dirty: formDirty,
    set,
    fill,
  } = useFormState('form', () => ({
    date: preOutward?.date ? istDayOf(preOutward.date) : today(),
    sale_order_id: refId(preOutward?.sale_order_id),
    company_group_id: refId(preOutward?.company_group_id),
    remarks: preOutward?.remarks ?? '',
  }));
  const saved = useMemo(() => (preOutward ? preOutwardRows(preOutward) : []), [preOutward]);
  const sent = useMemo(() => (preOutward ? sentByEntry(preOutward) : new Map()), [preOutward]);
  const editor = useStockRows('rows', saved);
  const [problem, setProblem] = useState<{ key: string; message: string } | null>(null);
  const saving = create.isPending || update.isPending;
  const { allowLeave, dialog } = useDiscardGuard((formDirty || editor.dirty) && !saving);
  useDefaultGroup(lookups, form.company_group_id, (company_group_id) => fill({ company_group_id }), isNew);

  const seesOrders = can('saleorder:read');
  const seesStock = can('inventory:read');
  const orders = useSaleOrders(undefined, seesOrders);
  const order: SaleOrder | undefined =
    orders.data?.find((item) => item._id === form.sale_order_id) ??
    (typeof preOutward?.sale_order_id === 'object' ? preOutward.sale_order_id : undefined);
  const offered = (orders.data ?? []).filter((item) => !item.is_completed || item._id === form.sale_order_id);

  // Opened from an order: it is chosen as soon as it is known.
  const wanted = isNew && !form.sale_order_id ? offered.find((item) => item._id === orderId) : undefined;
  useEffect(() => {
    if (wanted) fill({ sale_order_id: wanted._id, date: istDayOf(wanted.date) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);

  const ledger = useStockLedgerAll(seesStock);
  const ready = Boolean(order && form.company_group_id);
  const commodities = [...new Set(order?.orders.map((line) => refId(line.commodity_id)))];
  const several = commodities.length > 1;
  // What this pre-outward already holds is free for it to keep.
  const stock = useMemo(
    () =>
      ledgerSources(stockFor(ledger.data, order, form.company_group_id), lookups, takenByEntry(saved)).map((entry) =>
        several ? { ...entry, grade: `${lookups.commodityName(entry.commodityId)} · ${entry.grade}` } : entry
      ),
    [ledger.data, order, form.company_group_id, lookups, saved, several]
  );
  const filters = useStockFilters(lookups, commodities);
  const from = { day: form.date, of: 'the pre-outward date' };

  const errorOf = (key: string) => (problem?.key === key ? problem.message : undefined);
  const change = (patch: Partial<typeof form>) => {
    setProblem(null);
    set(patch);
  };
  /** Rows are stock for one order and of one group, so they go when that changes. */
  const changeKind = (patch: Partial<typeof form>) => {
    change(patch);
    filters.clear();
    editor.reset();
  };

  const findProblem = () => {
    if (!form.sale_order_id) return { key: 'sale_order_id', message: 'Choose a sale order' };
    if (!form.company_group_id) return { key: 'company_group_id', message: 'Choose a company group' };
    if (editor.rows.length === 0) return { key: 'rows', message: 'Add stock first' };
    if (editor.rows.some((row) => isDayBefore(row.date, form.date))) {
      return { key: 'date', message: 'A row is dated before the pre-outward' };
    }
    const message = takeProblem(editor.rows, stock, saved);
    return message ? { key: 'rows', message } : null;
  };

  const save = async () => {
    const failure = findProblem();
    setProblem(failure);
    if (failure) return toast.error(failure.message);
    const data = {
      ...form,
      allocations: editor.rows.map((row) => ({
        stock_ledger_id: row.ledger,
        bags_allocated: row.bags,
        allocated_weight: row.weight,
        date: row.date,
      })),
    };
    try {
      if (preOutward) {
        await update.mutateAsync({ id: preOutward._id, data });
        toast.success(`Pre-Outward #${preOutward.preout_no} updated`);
        allowLeave();
        goBack();
      } else {
        const created = await create.mutateAsync(data);
        toast.success(`Pre-Outward #${created.preout_no} created`);
        allowLeave();
        router.replace(`/operations/preoutward/${created._id}`);
      }
    } catch (error) {
      toastApiError(error, 'Could not save the pre-outward');
    }
  };

  return (
    <Screen edges={['top']}>
      <Header
        title={preOutward ? `Edit Pre-Outward #${preOutward.preout_no}` : 'New Pre-Outward'}
        subtitle="Reserve stock for a sale order"
      />
      <Body>
        {isNew && !seesOrders && (
          <Callout
            tone="warning"
            title="You cannot see sale orders"
            description="A pre-outward is made for a sale order. Ask your administrator for access to them."
          />
        )}
        <Card>
          <SectionHeader title="Details" />
          <View style={{ gap: theme.spacing.lg }}>
            <Field label="Sale order" required error={errorOf('sale_order_id')}>
              <Select
                title="Sale order"
                value={form.sale_order_id}
                options={isNew || !order ? offered.map(orderOption) : [orderOption(order)]}
                onChange={(sale_order_id) => {
                  if (sale_order_id === form.sale_order_id) return;
                  const chosen = offered.find((item) => item._id === sale_order_id);
                  changeKind({ sale_order_id, ...(chosen?.date && { date: istDayOf(chosen.date) }) });
                }}
                disabled={!isNew}
                error={Boolean(errorOf('sale_order_id'))}
                placeholder="Select sale order"
                emptyText={orders.isLoading ? 'Loading sale orders…' : 'No open sale orders'}
              />
            </Field>
            <MasterSelect
              module="company-group"
              label="Company group"
              required
              value={form.company_group_id}
              options={lookups.companyGroupOptions}
              onChange={(company_group_id) =>
                company_group_id !== form.company_group_id && changeKind({ company_group_id })
              }
              disabled={!isNew}
              error={errorOf('company_group_id')}
            />
            <Field label="Date" required error={errorOf('date')}>
              <DateField value={form.date} onChange={(date) => date && change({ date })} />
            </Field>
            <Field label="Remarks">
              <Input value={form.remarks} onChangeText={(remarks) => change({ remarks })} placeholder="Optional" />
            </Field>
          </View>
        </Card>

        {order && <OrderCard order={order} grades={gradeFills(order, editor.rows, ledger.data, lookups)} filled />}

        {(editor.rows.length > 0 || !isNew) && (
          <RowList
            title={`Reserved (${editor.rows.length})`}
            mode="edit"
            rows={editor.rows}
            editor={editor}
            stock={stock}
            used={sent}
            usedBy="Outwards have sent"
            from={from}
            empty="Nothing reserved. Pick stock below."
          />
        )}
        <StockPicker
          title="Available stock"
          stock={ready ? filters.filter(without(stock, editor.rows)).filter((entry) => entry.left.bags > 0) : []}
          toolbar={ready ? filters.toolbar : undefined}
          loading={ready && ledger.isLoading}
          disabled={saving}
          empty={
            !seesStock
              ? 'Your role cannot see the inventory.'
              : ready
                ? 'No stock of these commodities is available.'
                : 'Choose a sale order and company group to see their stock.'
          }
          from={from}
          onTake={(row) => {
            setProblem(null);
            editor.add(row);
          }}
        />
      </Body>
      {editor.rows.length > 0 && (
        <TallyBar
          items={[
            { label: 'Bags', value: formatNumber(editor.total.bags) },
            { label: 'Weight', value: `${formatNumber(editor.total.weight)} kg` },
            { label: 'Stock value', value: formatCurrency(valueOf(editor.rows, stock)) },
          ]}
        />
      )}
      <ActionBar>
        <Button label="Cancel" variant="outline" style={{ flex: 1 }} disabled={saving} onPress={goBack} />
        <Button
          label={isNew ? 'Create pre-outward' : 'Save changes'}
          style={{ flex: 2 }}
          loading={saving}
          onPress={() => void save()}
        />
      </ActionBar>
      {dialog}
    </Screen>
  );
}
