import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import {
  useCreateLot,
  useLot,
  usePreLot,
  usePreLots,
  useUpdateLot,
  useUpdatePreLot,
  type Lot,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { EditModes, SaveBar, type EditMode } from '@/components/save-bar';
import { Badge } from '@/components/ui/badge';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { Accordion, Callout, DetailRow, SwitchRow } from '@/components/ui/misc';
import { Body, Header, Screen } from '@/components/ui/screen';
import { Select } from '@/components/ui/select';
import { toast } from '@/components/ui/toast';
import { MasterSelect } from '@/features/masters/master-select';
import { ScopeMemos } from '@/features/memos/scope-memos';
import { InputMemosButton } from '@/features/memos/stock-memos';
import { useMasterLookups } from '@/features/operations/lookups';
import { preLotNoOf, statusBadge } from '@/features/stock/lot-figures';
import { LotHistory } from '@/features/stock/lot-history';
import { preLotFrom, PreLotTopUp, usePreLotStock, withAllocations } from '@/features/stock/pre-lot-top-up';
import { RowList } from '@/features/stock/row-list';
import {
  ledgerSources,
  newRow,
  overdrawn,
  preLotSources,
  takenByEntry,
  valueOf,
  without,
  type StockRow,
} from '@/features/stock/rows';
import { StockPicker } from '@/features/stock/stock-picker';
import { useStockRows } from '@/features/stock/use-stock-rows';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useFormState } from '@/hooks/use-form-state';
import { useFreshRecord } from '@/hooks/use-fresh-record';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { accessMessage } from '@/lib/access-message';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatDate, formatNumber, refId, today } from '@/lib/format';
import { fmtISTDay, isDayBefore, istDayOf } from '@/lib/ist-date';
import { lotStatus } from '@/lib/lot-status';
import { useTheme } from '@/theme';

type Mode = 'consume' | 'topup' | 'remove' | 'details';

const MODES: EditMode<Mode>[] = [
  { value: 'consume', label: 'Consume', hint: 'Take bags from the pre-lot. Inputs already saved stay as they are.' },
  { value: 'topup', label: 'Add to pre-lot', hint: "Move stock from the inventory into this lot's pre-lot." },
  { value: 'remove', label: 'Remove', hint: 'Delete inputs or reduce them. The bags go back to the pre-lot.' },
  { value: 'details', label: 'Details', hint: 'Change the date, machine, remarks and the day of each input.' },
];

/** New lot, one that is being worked on, or a finished one to look at. */
export default function LotFormRoute() {
  const { id, prelotId } = useLocalSearchParams<{ id?: string; prelotId?: string }>();
  const existing = useLot(id ?? '');
  const lot = useFreshRecord(existing, Boolean(id));
  // Keyed, because creating a lot opens it on this same screen.
  if (!id || lot) return <LotForm key={id ?? 'new'} initial={lot} preLotParam={prelotId} />;
  return (
    <Screen>
      <Header title="Lot" />
      {existing.isError ? (
        <ErrorState message={getErrorMessage(existing.error)} onRetry={() => void existing.refetch()} />
      ) : (
        <Loading label="Loading lot…" />
      )}
    </Screen>
  );
}

const inputRows = (lot: Lot): StockRow[] =>
  (lot.inputs ?? []).map((input) =>
    newRow({
      id: input._id,
      ledger: refId(input.stock_ledger_id),
      bags: Number(input.bags_consumed) || 0,
      weight: Number(input.consumed_weight) || 0,
      date: input.date ? istDayOf(input.date) : today(),
    })
  );

const NO_ROWS: StockRow[] = [];

function LotForm({ initial, preLotParam }: { initial?: Lot; preLotParam?: string }) {
  const theme = useTheme();
  const router = useRouter();
  const goBack = useGoBack('/operations/lot');
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const create = useCreateLot();
  const update = useUpdateLot();
  const updatePreLot = useUpdatePreLot();
  // As last saved: the screen stays open for the next change.
  const [{ lot, version }, setSaved] = useState({ lot: initial, version: 0 });
  const isNew = !lot;
  const readOnly = Boolean(lot && (lot.is_complete || !can('lot:update')));
  const [mode, setMode] = useState<Mode>('consume');

  const {
    values: form,
    dirty: formDirty,
    set,
    fill,
    reset: resetForm,
  } = useFormState(String(version), () => ({
    date: lot?.date ? istDayOf(lot.date) : today(),
    prelot_id: lot ? refId(lot.prelot_id) : (preLotParam ?? ''),
    machine_id: refId(lot?.machine_id),
    lock_machine: true,
    remarks: lot?.remarks ?? '',
  }));
  const saved = useMemo(() => (lot ? inputRows(lot) : NO_ROWS), [lot]);
  const editor = useStockRows(String(version), saved);
  // Stock picked in "Add to pre-lot", saved to the pre-lot with the Save button.
  const staged = useStockRows('staged', NO_ROWS);

  const seesPreLots = can('prelot:read');
  const preLots = usePreLots(undefined, isNew && seesPreLots);
  const preLotQuery = usePreLot(seesPreLots ? form.prelot_id : '');
  const preLot = preLotQuery.data?._id === form.prelot_id ? preLotQuery.data : undefined;
  const commodityId = refId(preLot?.commodity_id ?? lot?.commodity_id);
  const stock = useMemo(
    () =>
      preLot || !lot
        ? preLotSources(preLot, lookups, takenByEntry(saved))
        : // Without the pre-lot, the lot itself still names the stock it took.
          ledgerSources(
            lot.inputs.map((input) => input.stock_ledger_id).filter((entry) => typeof entry === 'object'),
            lookups
          ),
    [preLot, lot, lookups, saved]
  );
  const inventory = usePreLotStock(
    lookups,
    mode === 'topup' && !isNew && !readOnly ? commodityId : '',
    refId(preLot?.company_group_id)
  );

  const saving = create.isPending || update.isPending || updatePreLot.isPending;
  const dirty = !readOnly && (isNew ? editor.rows.length > 0 : formDirty || editor.dirty || staged.dirty);
  const reset = () => {
    resetForm();
    editor.reset();
    staged.reset();
  };
  const { guard, allowLeave, dialog } = useDiscardGuard(dirty && !saving, isNew ? undefined : reset);

  const preLotDay = preLot?.date ? istDayOf(preLot.date) : '';
  const tooEarly = Boolean(preLotDay && isDayBefore(form.date, preLotDay));
  const from = { day: form.date, of: 'the lot date' };

  const problem = () => {
    if (!form.prelot_id) return 'Select a pre-lot';
    if (!form.machine_id) return 'Select a machine';
    if (editor.kept.length === 0) {
      return isNew ? 'Add at least one input' : 'A lot needs at least one input. To empty it, delete the lot';
    }
    if (tooEarly) return `The lot cannot be dated before Pre-Lot #${preLot?.prelot_no} (${fmtISTDay(preLotDay)})`;
    if (editor.kept.some((row) => isDayBefore(row.date, form.date))) return 'An input cannot be dated before the lot';
    return overdrawn(editor.kept, stock);
  };

  const saveTopUp = async () => {
    if (!preLot) return;
    const { bags } = staged.total;
    try {
      await updatePreLot.mutateAsync({ id: preLot._id, data: { allocations: withAllocations(preLot, staged.rows) } });
      toast.success(`Added ${formatNumber(bags)} bags to Pre-Lot #${preLot.prelot_no}`);
      staged.reset();
    } catch (error) {
      toastApiError(error, 'Could not add stock to the pre-lot');
    }
  };

  const save = async () => {
    if (!isNew && mode === 'topup') return saveTopUp();
    const failure = problem();
    if (failure) return toast.error(failure);
    const data = {
      date: new Date(form.date).toISOString(),
      machine_id: form.machine_id,
      lock_machine: form.lock_machine,
      remarks: form.remarks,
      inputs: editor.kept.map((row) => ({
        // Sent back so the server's history can tell an edit from a removal and an addition.
        ...(row.id && { _id: row.id }),
        stock_ledger_id: row.ledger,
        bags_consumed: row.bags,
        consumed_weight: row.weight,
        date: new Date(row.date).toISOString(),
      })),
    };
    try {
      if (!lot) {
        const created = await create.mutateAsync({
          ...data,
          prelot_id: form.prelot_id,
          commodity_id: commodityId,
        } as unknown as Parameters<typeof create.mutateAsync>[0]);
        toast.success(`Lot #${created.lot_no} created`);
        allowLeave();
        router.replace(`/operations/lot/form?id=${created._id}`);
        return;
      }
      const { addedBags, removedBags } = editor.changes;
      const next = await update.mutateAsync({ id: lot._id, data });
      setSaved({ lot: next, version: version + 1 });
      toast.success(
        mode === 'consume'
          ? `Consumed ${formatNumber(addedBags)} bags into Lot #${lot.lot_no}`
          : mode === 'remove'
            ? `Removed ${formatNumber(removedBags)} bags from Lot #${lot.lot_no}`
            : `Lot #${lot.lot_no} details saved`,
        mode === 'remove' ? { description: 'They are back in the pre-lot' } : undefined
      );
    } catch (error) {
      toastApiError(error, 'Could not save the lot');
    }
  };

  const { changes, total } = editor;
  const amount = valueOf(editor.kept, stock);
  const figures = `${formatNumber(total.bags)} bags · ${formatNumber(total.weight)} kg · ${formatCurrency(amount)}`;
  const summary = isNew
    ? figures
    : {
        topup: `Adding ${formatNumber(staged.total.bags)} bags · ${formatNumber(staged.total.weight)} kg to Pre-Lot #${preLot?.prelot_no}`,
        consume: `Consuming ${formatNumber(changes.addedBags)} bags · ${formatNumber(changes.addedWeight)} kg`,
        remove: [
          `Removing ${formatNumber(changes.removedBags)} bags · ${formatNumber(changes.removedWeight)} kg`,
          changes.deletedRows > 0 && `${changes.deletedRows} deleted`,
          changes.reducedRows > 0 && `${changes.reducedRows} reduced`,
        ]
          .filter(Boolean)
          .join(' · '),
        details: 'Lot details or input dates changed',
      }[mode];

  const savedRows = editor.rows.filter((row) => row.id);
  const newRows = editor.rows.filter((row) => !row.id);
  const showDetails = !readOnly && (isNew || mode === 'details');
  const consuming = !readOnly && (isNew || mode === 'consume');
  // A machine another lot holds cannot be chosen; the one this lot holds can.
  const machines = lookups.machineOptions.map((option) => {
    const holder = lookups.raw.machines.find((machine) => machine._id === option.value)?.locked_in_lot;
    return holder && holder._id === lot?._id
      ? { ...option, disabled: false, description: 'Locked to this lot' }
      : option;
  });

  return (
    <Screen>
      <Header
        title={isNew ? 'New Lot' : `${readOnly ? '' : 'Edit '}Lot #${lot.lot_no}`}
        subtitle={isNew ? undefined : `Pre-Lot #${preLot?.prelot_no ?? preLotNoOf(lot) ?? ''}`}
        onBack={goBack}
      />
      <Body>
        {!isNew && !readOnly && (
          <EditModes modes={MODES} value={mode} onChange={(next) => guard(() => setMode(next))} />
        )}

        {!isNew && (readOnly || mode !== 'details') && (
          <Card>
            <Badge {...statusBadge(lotStatus(lot), true)} style={{ marginBottom: theme.spacing.sm }} />
            <DetailRow label="Lot date" value={formatDate(lot.date)} />
            <DetailRow label="Commodity" value={lookups.commodityName(commodityId)} />
            <DetailRow label="Company group" value={lookups.companyGroupName(refId(preLot?.company_group_id))} />
            <DetailRow label="Machine" value={lookups.machineName(form.machine_id)} />
            {!!lot.remarks && <DetailRow label="Remarks" value={lot.remarks} />}
          </Card>
        )}

        {isNew && !seesPreLots && (
          <Callout tone="warning" title="You cannot see pre-lots" description={accessMessage(['prelot:read'])!} />
        )}
        {showDetails && (
          <Card>
            <SectionHeader title="Lot details" />
            <View style={{ gap: theme.spacing.lg }}>
              {isNew && (
                <Field
                  label="Pre-lot"
                  required
                  hint={
                    preLot
                      ? [
                          lookups.commodityName(commodityId),
                          lookups.companyGroupName(refId(preLot.company_group_id)),
                          fmtISTDay(preLotDay),
                        ].join(' · ')
                      : 'Or start a new one from stock below'
                  }
                >
                  <Select
                    value={form.prelot_id}
                    onChange={(prelot_id) => {
                      set({ prelot_id });
                      editor.reset();
                    }}
                    title="Pre-lot"
                    options={[...(preLots.data ?? [])].reverse().map((item) => ({
                      value: item._id,
                      label: `Pre-Lot #${item.prelot_no} · ${lookups.commodityName(refId(item.commodity_id))}`,
                      description: fmtISTDay(item.date),
                    }))}
                    emptyText="No pre-lots yet"
                  />
                </Field>
              )}
              <Field
                label="Date"
                required
                error={tooEarly ? `Before the pre-lot date, ${fmtISTDay(preLotDay)}` : undefined}
              >
                <DateField value={form.date} min={preLotDay || undefined} onChange={(date) => date && set({ date })} />
              </Field>
              <MasterSelect
                module="machine"
                label="Machine"
                required
                value={form.machine_id}
                options={machines}
                onChange={(machine_id) => set({ machine_id })}
                onDefault={isNew ? (machine_id) => fill({ machine_id }) : undefined}
              />
              <SwitchRow
                label="Lock the machine to this lot"
                description="No other lot can use it until this one is complete"
                value={form.lock_machine}
                onValueChange={(lock_machine) => set({ lock_machine })}
              />
              <Field label="Remarks">
                <Input value={form.remarks} onChangeText={(remarks) => set({ remarks })} placeholder="Optional" />
              </Field>
            </View>
          </Card>
        )}

        {isNew && (!form.prelot_id || preLot) && can(form.prelot_id ? 'prelot:update' : 'prelot:create') && (
          <Card>
            <Accordion
              key={form.prelot_id || 'none'}
              title={preLot ? `Add stock to Pre-Lot #${preLot.prelot_no}` : 'Start a pre-lot from stock'}
              caption={preLot ? 'When it does not hold enough' : 'Creates a pre-lot and uses it for this lot'}
              defaultOpen={!form.prelot_id && Boolean(preLots.data) && preLots.data?.length === 0}
            >
              <PreLotTopUp preLot={preLot} lookups={lookups} onCreated={(created) => set({ prelot_id: created._id })} />
            </Accordion>
          </Card>
        )}

        {readOnly && <RowList title="Inputs" mode="read" rows={savedRows} stock={stock} />}

        {consuming && (
          <>
            {(!isNew || newRows.length > 0) && (
              <RowList
                title={isNew ? 'Going into this lot' : 'Being consumed'}
                mode="edit"
                rows={newRows}
                editor={editor}
                stock={stock}
                from={from}
                empty="Nothing picked yet. Consume bags from the pre-lot below."
              />
            )}
            <StockPicker
              title={preLot ? `In Pre-Lot #${preLot.prelot_no}` : 'Inputs from the pre-lot'}
              stock={without(stock, editor.rows)}
              loading={preLotQuery.isFetching}
              disabled={saving || preLotQuery.isFetching}
              empty={form.prelot_id ? 'This pre-lot has no stock.' : 'Select a pre-lot to see its stock.'}
              verb="Consume"
              from={from}
              action={
                <InputMemosButton
                  inputs={stock.map((entry) => ({ stockLedgerId: entry.id, entryNo: entry.entryNo }))}
                />
              }
              onTake={editor.add}
            />
            {savedRows.length > 0 && (
              <Card>
                <Accordion
                  title={`Already in Lot #${lot?.lot_no}`}
                  caption={`${savedRows.length} ${savedRows.length === 1 ? 'input' : 'inputs'}, not changed here`}
                >
                  <RowList title="Saved inputs" mode="read" rows={savedRows} stock={stock} />
                </Accordion>
              </Card>
            )}
          </>
        )}

        {!isNew && !readOnly && mode === 'topup' && preLot && (
          <>
            <RowList
              title={`Being added to Pre-Lot #${preLot.prelot_no}`}
              mode="edit"
              rows={staged.rows}
              editor={staged}
              stock={inventory.stock}
              from={preLotFrom(preLot)}
              empty="Nothing added yet. Pick stock below."
            />
            <StockPicker
              title="Inventory"
              stock={without(inventory.stock, staged.rows)}
              loading={inventory.loading}
              disabled={saving || inventory.loading}
              empty={inventory.empty}
              from={preLotFrom(preLot)}
              onTake={staged.add}
            />
          </>
        )}

        {!isNew && !readOnly && (mode === 'remove' || mode === 'details') && (
          <RowList
            title={`Inputs of Lot #${lot.lot_no}`}
            mode={mode === 'remove' ? 'reduce' : 'date'}
            rows={savedRows}
            editor={editor}
            stock={stock}
            from={from}
          />
        )}

        {!isNew && (
          <>
            <Card>
              <SectionHeader title="Input memos" caption="About what went in. Output memos are on Lot Output." />
              <ScopeMemos scopeType="LOT_INPUT" scopeId={lot._id} title={`Lot #${lot.lot_no} input`} />
            </Card>
            <LotHistory scope="lots" id={lot._id} title="Lot history" />
          </>
        )}
        {preLot && (
          <LotHistory
            scope="pre-lots"
            id={preLot._id}
            kinds={['PRELOT_ALLOCATION']}
            title={`Pre-Lot #${preLot.prelot_no} stock history`}
          />
        )}
      </Body>

      {!readOnly && (
        <SaveBar
          dirty={dirty}
          saving={saving}
          label={
            isNew
              ? 'Create lot'
              : {
                  consume: 'Save consumption',
                  topup: 'Save to pre-lot',
                  remove: 'Save removals',
                  details: 'Save details',
                }[mode]
          }
          summary={summary}
          idle={isNew ? 'Pick a pre-lot and consume bags to start the lot' : `Lot inputs: ${figures}`}
          onSave={() => void save()}
          onDiscard={isNew ? undefined : reset}
        />
      )}
      {dialog}
    </Screen>
  );
}
