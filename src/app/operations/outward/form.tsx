import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import {
  useCreateOutward,
  useOutward,
  useOutwardWeighBridgeEntries,
  usePreOutward,
  usePreOutwards,
  useUpdateOutward,
  type OutwardEntry,
  type SaleOrder,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { TallyBar } from '@/components/tally-bar';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { EmptyState, ErrorState, Loading } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { Callout, CheckboxRow } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { Select } from '@/components/ui/select';
import { toast } from '@/components/ui/toast';
import { FormMemos } from '@/features/memos/form-memos';
import { useMemoStage } from '@/features/memos/use-memo-stage';
import { useMasterLookups } from '@/features/operations/lookups';
import { OrderCard } from '@/features/outward/order-card';
import {
  dispatchPayload,
  needsCompany,
  openPreOutwards,
  OUTWARD_LOCKED,
  outwardProblem,
  outwardRows,
  preOutwardOption,
  trucksByOutward,
  type OutwardProblem,
  type PerRow,
} from '@/features/outward/outward';
import { preOutwardIdOf, preOutwardSources } from '@/features/outward/pre-outward';
import { gradeFills } from '@/features/outward/sale-order';
import { RowList } from '@/features/stock/row-list';
import { takenByEntry, valueOf, without, type StockRow } from '@/features/stock/rows';
import { StockPicker } from '@/features/stock/stock-picker';
import { useStockRows } from '@/features/stock/use-stock-rows';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useFormState } from '@/hooks/use-form-state';
import { useFreshRecord } from '@/hooks/use-fresh-record';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatNumber, refId, today } from '@/lib/format';
import { istDayOf } from '@/lib/ist-date';
import { defaultIdFrom } from '@/lib/master-flags';
import { useTheme } from '@/theme';

/** Sends the stock of a pre-outward to its buyer. New or existing; `?preOutwardId=` starts it for one. */
export default function OutwardFormRoute() {
  const { id, preOutwardId } = useLocalSearchParams<{ id?: string; preOutwardId?: string }>();
  const { can } = usePermissions();
  const existing = useOutward(id ?? '');
  const outward = useFreshRecord(existing, Boolean(id));
  const trucks = useOutwardWeighBridgeEntries(undefined, Boolean(id) && can('wbo:read'));

  if (id && trucksByOutward(trucks.data).has(id)) {
    return (
      <Screen>
        <Header title={outward ? `Outward #${outward.outward_no}` : 'Outward'} />
        <EmptyState icon="lock-closed-outline" title="This outward cannot be changed" description={OUTWARD_LOCKED} />
      </Screen>
    );
  }
  if (!id || outward) return <OutwardForm key={id ?? 'new'} outward={outward} preOutwardId={preOutwardId} />;
  return (
    <Screen>
      <Header title="Outward" />
      {existing.isError ? (
        <ErrorState message={getErrorMessage(existing.error)} onRetry={() => void existing.refetch()} />
      ) : (
        <Loading label="Loading outward…" />
      )}
    </Screen>
  );
}

function OutwardForm({ outward, preOutwardId = '' }: { outward?: OutwardEntry; preOutwardId?: string }) {
  const theme = useTheme();
  const router = useRouter();
  const goBack = useGoBack('/operations/outward');
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const create = useCreateOutward();
  const update = useUpdateOutward();
  const stage = useMemoStage();
  const isNew = !outward;

  const saved = useMemo(() => (outward ? outwardRows(outward) : []), [outward]);
  const editor = useStockRows('rows', saved);
  const {
    values: form,
    dirty: formDirty,
    set,
  } = useFormState('form', () => ({
    date: outward?.date ? istDayOf(outward.date) : today(),
    preoutward_id: outward ? preOutwardIdOf(outward) : preOutwardId,
    remarks: outward?.remarks ?? '',
    /** Null until the user says otherwise: then it stays as the order is. */
    completes: null as boolean | null,
    companies: Object.fromEntries(
      saved.map((row, index) => [row.key, refId(outward?.dispatches[index]?.company_id)])
    ) as PerRow,
    rowRemarks: {} as PerRow,
  }));
  const [problem, setProblem] = useState<OutwardProblem | null>(null);
  const saving = create.isPending || update.isPending;
  const { allowLeave, dialog } = useDiscardGuard((formDirty || editor.dirty || stage.total > 0) && !saving);

  const seesPreOutwards = can('preoutward:read');
  const list = usePreOutwards(undefined, isNew && seesPreOutwards);
  const chosen = usePreOutward(seesPreOutwards ? form.preoutward_id : '');
  const preOutward = chosen.data;
  const order: SaleOrder | undefined =
    typeof preOutward?.sale_order_id === 'object' ? preOutward.sale_order_id : undefined;
  const completes = form.completes ?? order?.is_completed ?? false;

  // What this outward already sends is free for it to keep.
  const stock = useMemo(
    () => preOutwardSources(preOutward, lookups, takenByEntry(saved)),
    [preOutward, lookups, saved]
  );
  const entryOf = (row: StockRow) => stock.find((entry) => entry.id === row.ledger);

  const groupId = refId(preOutward?.company_group_id);
  const group = lookups.raw.companyGroups.find((item) => item._id === groupId);
  const members = lookups.companyOptions.filter((option) => group?.company_ids?.includes(option.value));
  const usualCompany = defaultIdFrom(members.map((option) => ({ ...option, _id: option.value }))) ?? '';
  const companies: PerRow = Object.fromEntries(
    editor.rows.map((row) => [row.key, form.companies[row.key] ?? usualCompany])
  );

  const errorOf = (key: OutwardProblem['key']) => (problem?.key === key ? problem.message : undefined);
  const change = (patch: Parameters<typeof set>[0]) => {
    setProblem(null);
    set(patch);
  };

  const save = async () => {
    const failure = outwardProblem({ preOutward, date: form.date, rows: editor.rows, stock, companies });
    setProblem(failure);
    if (failure) return toast.error(failure.message);
    const data = {
      date: form.date,
      remarks: form.remarks,
      mark_sale_order_completed: completes,
      dispatches: dispatchPayload(editor.rows, stock, companies, form.rowRemarks),
    };
    try {
      if (outward) {
        await update.mutateAsync({ id: outward._id, data });
        toast.success(`Outward #${outward.outward_no} updated`);
        allowLeave();
        goBack();
      } else {
        const created = await create.mutateAsync({
          ...data,
          preoutward_id: form.preoutward_id,
          dispatches: data.dispatches.map((row) => ({ ...row, preoutward_id: form.preoutward_id })),
        });
        const title = `Outward #${created.outward_no}`;
        if (stage.total > 0) await stage.flush({ scopeType: 'OUTWARD', id: created._id, title });
        toast.success(`${title} created`);
        allowLeave();
        router.replace(`/operations/outward/${created._id}`);
      }
    } catch (error) {
      toastApiError(error, 'Could not save the outward');
    }
  };

  const offered = openPreOutwards(list.data);
  const options = [
    ...(preOutward && !offered.some((item) => item._id === preOutward._id) ? [preOutward] : []),
    ...offered,
  ].map(preOutwardOption);

  return (
    <Screen edges={['top']}>
      <Header
        title={outward ? `Edit Outward #${outward.outward_no}` : 'New Outward'}
        subtitle="Send reserved stock to its buyer"
      />
      <Body>
        {!seesPreOutwards && (
          <Callout
            tone="warning"
            title="You cannot see pre-outwards"
            description="An outward sends the stock of a pre-outward. Ask your administrator for access to them."
          />
        )}
        <Card>
          <SectionHeader title="Details" />
          <View style={{ gap: theme.spacing.lg }}>
            <Field label="Pre-outward" required error={errorOf('preoutward_id')}>
              <Select
                title="Pre-outward"
                value={form.preoutward_id}
                options={options}
                onChange={(preoutward_id) => {
                  if (preoutward_id === form.preoutward_id) return;
                  // Rows are stock of one pre-outward.
                  change({ preoutward_id, companies: {}, rowRemarks: {}, completes: null });
                  editor.reset();
                }}
                disabled={!isNew}
                error={Boolean(errorOf('preoutward_id'))}
                placeholder="Select pre-outward"
                emptyText={list.isLoading ? 'Loading pre-outwards…' : 'No pre-outward has bags left to send'}
              />
            </Field>
            <Field label="Dispatch date" required error={errorOf('date')}>
              <DateField value={form.date} onChange={(date) => date && change({ date })} />
            </Field>
            <Field label="Remarks">
              <Input value={form.remarks} onChangeText={(remarks) => change({ remarks })} placeholder="Optional" />
            </Field>
          </View>
        </Card>

        {order && <OrderCard order={order} grades={gradeFills(order, [], undefined, lookups)} />}

        {(editor.rows.length > 0 || !isNew) && (
          <RowList
            title={`Sending (${editor.rows.length})`}
            mode="edit"
            rows={editor.rows}
            editor={editor}
            stock={stock}
            noDate
            empty="Nothing to send. Pick stock below."
            footer={(row) => {
              const entry = entryOf(row);
              const shared = needsCompany(entry);
              if (!shared && !isNew) return null;
              return (
                <View style={{ gap: theme.spacing.md, marginTop: theme.spacing.md }}>
                  {shared && (
                    <Field
                      label={`Company for #${entry!.entryNo}`}
                      required
                      hint="This stock belongs to the whole group"
                      error={errorOf(`company:${row.key}`)}
                    >
                      <Select
                        title={`Company for #${entry!.entryNo}`}
                        value={companies[row.key]}
                        options={members}
                        onChange={(company) =>
                          change((current) => ({ companies: { ...current.companies, [row.key]: company } }))
                        }
                        error={Boolean(errorOf(`company:${row.key}`))}
                        placeholder="Select company"
                        emptyText="This company group has no companies"
                      />
                    </Field>
                  )}
                  {isNew && (
                    <Field label={`Remarks for #${entry?.entryNo}`} hint="Added to the remarks of the outward">
                      <Input
                        value={form.rowRemarks[row.key] ?? ''}
                        onChangeText={(text) =>
                          change((current) => ({ rowRemarks: { ...current.rowRemarks, [row.key]: text } }))
                        }
                        placeholder="Optional"
                      />
                    </Field>
                  )}
                </View>
              );
            }}
          />
        )}
        <StockPicker
          title="Reserved stock"
          caption={preOutward ? `Left to send from Pre-Outward #${preOutward.preout_no}` : undefined}
          stock={without(stock, editor.rows).filter((entry) => entry.left.bags > 0)}
          loading={chosen.isLoading}
          disabled={saving}
          empty={
            !form.preoutward_id
              ? 'Choose a pre-outward to see its stock.'
              : chosen.isError
                ? getErrorMessage(chosen.error)
                : 'Nothing more is left to send.'
          }
          noDate
          onTake={(row) => {
            setProblem(null);
            editor.add(row);
          }}
        />

        {order && (
          <Card>
            <CheckboxRow
              label={`Complete sale order #${order.order_no}`}
              description="This is the last dispatch for it. No more pre-outwards or outwards can be made for it."
              checked={completes}
              onChange={(value) => change({ completes: value })}
            />
          </Card>
        )}

        <Card>
          <SectionHeader title="Photos, videos and notes" caption="Loading, packing, the truck leaving" />
          <FormMemos
            scopeType="OUTWARD"
            recordId={outward?._id}
            title={outward ? `Outward #${outward.outward_no}` : 'New outward'}
            stage={stage}
          />
        </Card>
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
          label={isNew ? 'Create outward' : 'Save changes'}
          style={{ flex: 2 }}
          loading={saving}
          onPress={() => void save()}
        />
      </ActionBar>
      {dialog}
    </Screen>
  );
}
