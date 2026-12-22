import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { useCreatePreLot, usePreLot, useStockLedger, useUpdatePreLot, type PreLot } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { EditModes, SaveBar, type EditMode } from '@/components/save-bar';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { Accordion } from '@/components/ui/misc';
import { Body, Header, Screen } from '@/components/ui/screen';
import { toast } from '@/components/ui/toast';
import { MasterSelect } from '@/features/masters/master-select';
import { useMasterLookups } from '@/features/operations/lookups';
import { RowList } from '@/features/stock/row-list';
import {
  ledgerSources,
  overdrawn,
  preLotRows,
  takenByEntry,
  usedByLots,
  valueOf,
  without,
} from '@/features/stock/rows';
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

type Mode = 'add' | 'remove' | 'details';

const MODES: EditMode<Mode>[] = [
  { value: 'add', label: 'Add stock', hint: 'Pick stock to add. Rows already in the pre-lot stay as they are.' },
  {
    value: 'remove',
    label: 'Remove stock',
    hint: 'Delete rows or reduce them. Bags that lots have used have to stay.',
  },
  { value: 'details', label: 'Edit details', hint: 'Change the date, remarks and the day of each row.' },
];

/** New pre-lot, or changing one: what an edit may change is one aspect at a time, as in the web client. */
export default function PreLotFormRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = usePreLot(id ?? '');
  const preLot = useFreshRecord(existing, Boolean(id));
  if (!id || preLot) return <PreLotForm key={id ?? 'new'} initial={preLot} />;
  return (
    <Screen>
      <Header title="Pre-lot" />
      {existing.isError ? (
        <ErrorState message={getErrorMessage(existing.error)} onRetry={() => void existing.refetch()} />
      ) : (
        <Loading label="Loading pre-lot…" />
      )}
    </Screen>
  );
}

function PreLotForm({ initial }: { initial?: PreLot }) {
  const theme = useTheme();
  const router = useRouter();
  const goBack = useGoBack('/operations/prelot');
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const create = useCreatePreLot();
  const update = useUpdatePreLot();
  // As last saved: the screen stays open for the next change.
  const [{ preLot, version }, setSaved] = useState({ preLot: initial, version: 0 });
  const isNew = !preLot;
  const [mode, setMode] = useState<Mode>('add');

  const {
    values: form,
    dirty: formDirty,
    set,
    fill,
    reset: resetForm,
  } = useFormState(String(version), () => ({
    date: preLot?.date ? istDayOf(preLot.date) : today(),
    commodity_id: refId(preLot?.commodity_id),
    company_group_id: refId(preLot?.company_group_id),
    remarks: preLot?.remarks ?? '',
  }));
  const saved = useMemo(() => (preLot ? preLotRows(preLot) : []), [preLot]);
  const editor = useStockRows(String(version), saved);
  const used = useMemo(() => (preLot ? usedByLots(preLot) : new Map()), [preLot]);
  const dirty = isNew ? editor.rows.length > 0 : formDirty || editor.dirty;
  const saving = create.isPending || update.isPending;

  const reset = () => {
    resetForm();
    editor.reset();
  };
  const { guard, allowLeave, dialog } = useDiscardGuard(dirty && !saving, isNew ? undefined : reset);

  useDefaultGroup(lookups, form.company_group_id, (company_group_id) => fill({ company_group_id }), isNew);

  const seesStock = can('inventory:read');
  const ready = Boolean(form.commodity_id && form.company_group_id);
  const ledger = useStockLedger(
    ready && seesStock
      ? { commodity_id: form.commodity_id, company_group_id: form.company_group_id }
      : { commodity_id: '', company_group_id: '' }
  );
  // What this pre-lot already holds is free for it to keep.
  const stock = useMemo(() => ledgerSources(ledger.data, lookups, takenByEntry(saved)), [ledger.data, lookups, saved]);
  const filters = useStockFilters(lookups, form.commodity_id);
  const from = { day: form.date, of: 'the pre-lot date' };

  /** Rows are stock of one commodity and group, so they go when that changes. */
  const changeKind = (patch: { commodity_id?: string; company_group_id?: string }) => {
    set(patch);
    filters.clear();
    editor.reset();
  };

  const problem = () => {
    if (!form.commodity_id) return 'Select a commodity';
    if (!form.company_group_id) return 'Select a company group';
    if (editor.kept.length === 0) {
      return isNew ? 'Add stock first' : 'A pre-lot needs at least one row. To empty it, delete the pre-lot';
    }
    if (editor.kept.some((row) => isDayBefore(row.date, form.date))) {
      return 'A row cannot be dated before the pre-lot';
    }
    return mode === 'add' ? overdrawn(editor.kept, stock) : null;
  };

  const save = async () => {
    const failure = problem();
    if (failure) return toast.error(failure);
    const data = {
      date: new Date(form.date).toISOString(),
      commodity_id: form.commodity_id,
      company_group_id: form.company_group_id,
      remarks: form.remarks,
      allocations: editor.kept.map((row) => ({
        // Sent back so the server's history can tell an edit from a removal and an addition.
        ...(row.id && { _id: row.id }),
        stock_ledger_id: row.ledger,
        bags_allocated: row.bags,
        allocated_weight: row.weight,
        date: new Date(row.date).toISOString(),
      })),
    };
    try {
      if (!preLot) {
        const created = await create.mutateAsync(data);
        toast.success(`Pre-Lot #${created.prelot_no} created`);
        allowLeave();
        router.replace(`/operations/prelot/${created._id}`);
        return;
      }
      const { addedBags, removedBags } = editor.changes;
      const next = await update.mutateAsync({ id: preLot._id, data });
      setSaved({ preLot: next, version: version + 1 });
      toast.success(
        mode === 'add'
          ? `Added ${addedBags} bags to Pre-Lot #${preLot.prelot_no}`
          : mode === 'remove'
            ? `Removed ${removedBags} bags from Pre-Lot #${preLot.prelot_no}`
            : `Pre-Lot #${preLot.prelot_no} details saved`
      );
    } catch (error) {
      toastApiError(error, 'Could not save the pre-lot');
    }
  };

  const { changes, total } = editor;
  const figures = `${formatNumber(total.bags)} bags · ${formatNumber(total.weight)} kg · ${formatCurrency(valueOf(editor.kept, stock))}`;
  const summary =
    isNew || mode === 'details'
      ? isNew
        ? figures
        : 'Date, remarks or row dates changed'
      : mode === 'add'
        ? `Adding ${formatNumber(changes.addedBags)} bags · ${formatNumber(changes.addedWeight)} kg`
        : [
            `Removing ${formatNumber(changes.removedBags)} bags · ${formatNumber(changes.removedWeight)} kg`,
            changes.deletedRows > 0 && `${changes.deletedRows} deleted`,
            changes.reducedRows > 0 && `${changes.reducedRows} reduced`,
          ]
            .filter(Boolean)
            .join(' · ');

  const savedRows = editor.rows.filter((row) => row.id);
  const newRows = editor.rows.filter((row) => !row.id);

  return (
    <Screen>
      <Header
        title={isNew ? 'New Pre-Lot' : `Edit Pre-Lot #${preLot.prelot_no}`}
        subtitle={
          isNew
            ? undefined
            : [lookups.commodityName(form.commodity_id), lookups.companyGroupName(form.company_group_id)].join(' · ')
        }
        onBack={goBack}
      />
      <Body>
        {!isNew && <EditModes modes={MODES} value={mode} onChange={(next) => guard(() => setMode(next))} />}

        {(isNew || mode === 'details') && (
          <Card>
            <SectionHeader title="Details" />
            <View style={{ gap: theme.spacing.lg }}>
              <Field label="Date" required>
                <DateField value={form.date} onChange={(date) => date && set({ date })} />
              </Field>
              {isNew && (
                <>
                  <MasterSelect
                    module="commodity"
                    label="Commodity"
                    required
                    value={form.commodity_id}
                    options={lookups.commodityOptions}
                    onChange={(commodity_id) => changeKind({ commodity_id })}
                    onDefault={(commodity_id) => fill({ commodity_id })}
                  />
                  <MasterSelect
                    module="company-group"
                    label="Company group"
                    required
                    value={form.company_group_id}
                    options={lookups.companyGroupOptions}
                    onChange={(company_group_id) => changeKind({ company_group_id })}
                  />
                </>
              )}
              <Field label="Remarks">
                <Input value={form.remarks} onChangeText={(remarks) => set({ remarks })} placeholder="Optional" />
              </Field>
            </View>
          </Card>
        )}

        {(isNew || mode === 'add') && (
          <>
            {(!isNew || newRows.length > 0) && (
              <RowList
                title={isNew ? 'In this pre-lot' : 'Being added'}
                mode="edit"
                rows={newRows}
                editor={editor}
                stock={stock}
                from={from}
                empty="Nothing added yet. Pick stock below."
              />
            )}
            <StockPicker
              title="Available stock"
              stock={ready ? filters.filter(without(stock, editor.rows)) : []}
              toolbar={ready ? filters.toolbar : undefined}
              loading={ledger.isFetching}
              disabled={saving || (ledger.isFetching && version > 0)}
              empty={
                !seesStock
                  ? 'Your role cannot see the inventory.'
                  : ready
                    ? 'No stock matches.'
                    : 'Select a commodity and company group to see their stock.'
              }
              from={from}
              onTake={editor.add}
            />
            {savedRows.length > 0 && (
              <Card>
                <Accordion
                  title={`Already in Pre-Lot #${preLot?.prelot_no}`}
                  caption={`${savedRows.length} ${savedRows.length === 1 ? 'row' : 'rows'}, not changed here`}
                >
                  <RowList title="Saved rows" mode="read" rows={savedRows} stock={stock} />
                </Accordion>
              </Card>
            )}
          </>
        )}
        {!isNew && mode !== 'add' && (
          <RowList
            title={`Rows in Pre-Lot #${preLot.prelot_no}`}
            mode={mode === 'remove' ? 'reduce' : 'date'}
            rows={savedRows}
            editor={editor}
            stock={stock}
            used={used}
            from={from}
          />
        )}
      </Body>
      <SaveBar
        dirty={dirty}
        saving={saving}
        label={
          isNew
            ? 'Create pre-lot'
            : mode === 'add'
              ? 'Save additions'
              : mode === 'remove'
                ? 'Save removals'
                : 'Save details'
        }
        summary={summary}
        idle={isNew ? 'Pick stock to start the pre-lot' : `Pre-lot total: ${figures}`}
        onSave={() => void save()}
        onDiscard={isNew ? undefined : reset}
      />
      {dialog}
    </Screen>
  );
}
