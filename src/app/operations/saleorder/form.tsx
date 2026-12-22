import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { useCreateSaleOrder, useSaleOrder, useUpdateSaleOrder, type SaleOrder } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { LineCard } from '@/components/line-card';
import { TallyBar } from '@/components/tally-bar';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Field, NumberInput } from '@/components/ui/field';
import { Callout, DetailRow, SwitchRow } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { toast } from '@/components/ui/toast';
import { MasterSelect } from '@/features/masters/master-select';
import { useMasterLookups } from '@/features/operations/lookups';
import {
  canToggleOrder,
  COMPLETE_NEEDS_OUTWARD,
  itemsChanged,
  newOrderLine,
  orderPayload,
  orderProblem,
  orderTotals,
  orderValues,
  type OrderLine,
  type OrderProblem,
  type SaleOrderValues,
} from '@/features/outward/sale-order';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useFormState } from '@/hooks/use-form-state';
import { useFreshRecord } from '@/hooks/use-fresh-record';
import { useGoBack } from '@/hooks/use-go-back';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatNumber } from '@/lib/format';
import { defaultIdFrom } from '@/lib/master-flags';
import { useTheme } from '@/theme';

/** Sale order, new or existing: the buyer and dates, then a card for each grade. */
export default function SaleOrderFormRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useSaleOrder(id ?? '');
  const order = useFreshRecord(existing, Boolean(id));

  if (!id || order) return <SaleOrderForm key={id ?? 'new'} order={order} />;
  return (
    <Screen>
      <Header title="Sale order" />
      {existing.isError ? (
        <ErrorState message={getErrorMessage(existing.error)} onRetry={() => void existing.refetch()} />
      ) : (
        <Loading label="Loading sale order…" />
      )}
    </Screen>
  );
}

function SaleOrderForm({ order }: { order?: SaleOrder }) {
  const theme = useTheme();
  const goBack = useGoBack('/operations/saleorder');
  const lookups = useMasterLookups();
  const create = useCreateSaleOrder();
  const update = useUpdateSaleOrder();
  const isNew = !order;

  const { values: form, dirty, set, fill } = useFormState<SaleOrderValues>('form', () => orderValues(order));
  const [open, setOpen] = useState<string | null>(form.lines.length === 1 ? form.lines[0].key : null);
  const [problem, setProblem] = useState<OrderProblem | null>(null);
  const saving = create.isPending || update.isPending;
  const { allowLeave, dialog } = useDiscardGuard(dirty && !saving);
  const locked = form.is_completed;

  // The default commodity, and its default grade, in lines still empty.
  const { commodities, grades } = lookups.raw;
  useEffect(() => {
    if (!isNew) return;
    const filled = form.lines.map((line) => {
      const commodity_id = line.commodity_id || defaultIdFrom(commodities) || '';
      const grade_id =
        line.grade_id || defaultIdFrom(grades.filter((grade) => grade.commodity_id === commodity_id)) || '';
      return commodity_id === line.commodity_id && grade_id === line.grade_id
        ? line
        : { ...line, commodity_id, grade_id };
    });
    if (filled.some((line, index) => line !== form.lines[index])) fill({ lines: filled });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.lines, commodities, grades]);

  const buyers = lookups.vendorOptions.filter(
    (option) =>
      option.value === form.vendor_id ||
      lookups.raw.vendors.find((vendor) => vendor._id === option.value)?.category?.includes('buyer')
  );

  const errorOf = (key: string, line?: string) =>
    problem?.key === key && problem.line === line ? problem.message : undefined;
  const change = (patch: Partial<SaleOrderValues>) => {
    setProblem(null);
    set(patch);
  };
  const changeLine = (key: string, patch: Partial<OrderLine>) => {
    setProblem(null);
    set((current) => ({ lines: current.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) }));
  };
  const addLine = () => {
    const line = newOrderLine();
    change({ lines: [...form.lines, line] });
    setOpen(line.key);
  };

  const save = async () => {
    const failure = orderProblem(form);
    setProblem(failure);
    if (failure) {
      if (failure.line) setOpen(failure.line);
      return toast.error(failure.message);
    }
    const { delivery_by_date, ...data } = orderPayload(form);
    try {
      if (order) {
        // An empty date clears the saved one.
        await update.mutateAsync({ id: order._id, data: { ...data, delivery_by_date } });
        toast.success(`Sale order #${order.order_no} updated`);
      } else {
        const created = await create.mutateAsync({ ...data, delivery_by_date: delivery_by_date || undefined });
        toast.success(`Sale order #${created.order_no} created`);
      }
      allowLeave();
      goBack();
    } catch (error) {
      toastApiError(error, 'Could not save the sale order');
    }
  };

  const totals = orderTotals(form.lines);
  const itemsEdited = Boolean(order) && itemsChanged(form, order!);

  return (
    <Screen edges={['top']}>
      <Header title={order ? `Edit order #${order.order_no}` : 'New Sale Order'} subtitle="What a buyer has ordered" />
      <Body>
        <Card>
          <SectionHeader title="Order" />
          <View style={{ gap: theme.spacing.lg }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.md }}>
              <Field label="Date" required error={errorOf('date')} style={{ flex: 1, minWidth: 130 }}>
                <DateField value={form.date} onChange={(date) => change({ date })} />
              </Field>
              <Field label="Delivery by" style={{ flex: 1, minWidth: 130 }}>
                <DateField
                  value={form.delivery_by_date}
                  onChange={(delivery_by_date) => change({ delivery_by_date })}
                  clearable
                />
              </Field>
            </View>
            <MasterSelect
              module="vendor"
              label="Buyer"
              required
              value={form.vendor_id}
              options={buyers}
              onChange={(vendor_id) => change({ vendor_id })}
              onDefault={isNew ? (vendor_id) => fill({ vendor_id }) : undefined}
              initial={{ category: ['buyer'] }}
              disabled={!isNew}
              error={errorOf('vendor_id')}
            />
            {order && (
              <SwitchRow
                label="Completed"
                description={
                  itemsEdited
                    ? 'Save the changed items before completing the order.'
                    : canToggleOrder(order)
                      ? 'Closed: no longer offered for new pre-outwards and outwards.'
                      : `${COMPLETE_NEEDS_OUTWARD}.`
                }
                value={form.is_completed}
                disabled={!canToggleOrder(order) || (itemsEdited && !form.is_completed)}
                onValueChange={(is_completed) => change({ is_completed })}
              />
            )}
          </View>
        </Card>

        <SectionHeader
          title={`Items (${form.lines.length})`}
          action={!locked && <Button label="Another item" icon="add" size="sm" variant="outline" onPress={addLine} />}
        />
        {locked && (
          <Callout title="The items of a completed order are fixed" description="Reopen the order to change them." />
        )}
        {form.lines.map((line, index) => {
          const value = (Number(line.total_weight) || 0) * (Number(line.rate) || 0);
          return (
            <LineCard
              key={line.key}
              index={index}
              name="item"
              title={line.grade_id ? lookups.gradeName(line.grade_id) : 'New item'}
              subtitle={line.commodity_id ? lookups.commodityName(line.commodity_id) : 'Choose the goods'}
              value={line.bags ? `${formatNumber(line.bags)} bags` : undefined}
              problem={problem?.line === line.key ? problem.message : undefined}
              open={open === line.key}
              onToggle={() => setOpen(open === line.key ? null : line.key)}
              onRemove={
                form.lines.length > 1 && !locked
                  ? () => change({ lines: form.lines.filter((other) => other.key !== line.key) })
                  : undefined
              }
            >
              <MasterSelect
                module="commodity"
                label="Commodity"
                required
                value={line.commodity_id}
                options={lookups.commodityOptions}
                onChange={(commodity_id) =>
                  commodity_id !== line.commodity_id && changeLine(line.key, { commodity_id, grade_id: '' })
                }
                disabled={locked}
                error={errorOf('commodity_id', line.key)}
              />
              <MasterSelect
                module="grade"
                label="Grade"
                required
                value={line.grade_id}
                options={lookups.gradeOptionsFor(line.commodity_id)}
                onChange={(grade_id) => changeLine(line.key, { grade_id })}
                initial={{ commodity_id: line.commodity_id }}
                disabled={locked || !line.commodity_id}
                placeholder={line.commodity_id ? 'Select' : 'Choose a commodity first'}
                error={errorOf('grade_id', line.key)}
              />
              <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
                <Field label="Bags" required style={{ flex: 1 }} error={errorOf('bags', line.key)}>
                  <NumberInput
                    integer
                    value={line.bags}
                    onChangeValue={(bags) => changeLine(line.key, { bags })}
                    readOnly={locked}
                  />
                </Field>
                <Field label="Weight" required style={{ flex: 1 }} error={errorOf('total_weight', line.key)}>
                  <NumberInput
                    value={line.total_weight}
                    onChangeValue={(total_weight) => changeLine(line.key, { total_weight })}
                    suffix="kg"
                    readOnly={locked}
                  />
                </Field>
              </View>
              <Field label="Rate" required hint="Per kg" error={errorOf('rate', line.key)}>
                <NumberInput
                  value={line.rate}
                  onChangeValue={(rate) => changeLine(line.key, { rate })}
                  suffix="₹"
                  readOnly={locked}
                />
              </Field>
              <DetailRow label="Value" value={value ? formatCurrency(value) : null} emphasis />
            </LineCard>
          );
        })}
      </Body>
      <TallyBar
        items={[
          { label: 'Bags', value: formatNumber(totals.bags) },
          { label: 'Weight', value: `${formatNumber(totals.weight)} kg` },
          { label: 'Value', value: formatCurrency(totals.amount) },
        ]}
      />
      <ActionBar>
        <Button label="Cancel" variant="outline" style={{ flex: 1 }} disabled={saving} onPress={goBack} />
        <Button
          label={order ? 'Save changes' : 'Create order'}
          style={{ flex: 2 }}
          loading={saving}
          onPress={() => void save()}
        />
      </ActionBar>
      {dialog}
    </Screen>
  );
}
