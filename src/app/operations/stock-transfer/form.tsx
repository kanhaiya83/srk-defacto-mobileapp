import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { useCreateTransferChallan, useStockLedgerAll } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { FieldFilterButton } from '@/components/filters/field-filters';
import { EditModes, SaveBar, type EditMode } from '@/components/save-bar';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { ErrorState } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { DetailRow } from '@/components/ui/misc';
import { Body, Header, Screen } from '@/components/ui/screen';
import { Select } from '@/components/ui/select';
import { ConfirmSheet } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { MasterSelect } from '@/features/masters/master-select';
import { useMasterLookups } from '@/features/operations/lookups';
import {
  challanDetailsError,
  emptyChallanDetails,
  toChallanHeader,
  type ChallanDetailsKey,
  type ChallanDetailsValues,
} from '@/features/stock/challan-details';
import { ChallanFields } from '@/features/stock/challan-fields';
import { RowList } from '@/features/stock/row-list';
import { ledgerSources, overdrawn, without, type StockSource } from '@/features/stock/rows';
import { StockPicker } from '@/features/stock/stock-picker';
import { bagWeightOf, challanNo, transferProblem } from '@/features/stock/transfer';
import { useDefaultGroup } from '@/features/stock/use-default-group';
import { useStockRows } from '@/features/stock/use-stock-rows';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useFieldFilters } from '@/hooks/use-field-filters';
import { useFormState } from '@/hooks/use-form-state';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatNumber, refId, today } from '@/lib/format';
import { STOCK_SOURCE_LABEL } from '@/lib/stock-source';
import { useTheme } from '@/theme';

type Step = 'stock' | 'destination' | 'truck';

const STEPS: EditMode<Step>[] = [
  { value: 'stock', label: '1. Stock', hint: 'Pick what goes on the truck. One challan is made for all of it.' },
  { value: 'destination', label: '2. Destination', hint: 'Where the truck unloads, and whose stock it becomes.' },
  { value: 'truck', label: '3. Truck', hint: 'The vehicle, its driver and the weigh bridge slip.' },
];

/** The whole group, rather than one of its companies. */
const GROUP = 'group';

/** A new transfer: one challan for a truck, with a transfer for each stock entry on it. */
export default function StockTransferForm() {
  const theme = useTheme();
  const goBack = useGoBack('/operations/stock-transfer');
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const seesStock = can('inventory:read');
  const ledger = useStockLedgerAll(seesStock);
  const create = useCreateTransferChallan();
  const [step, setStep] = useState<Step>('stock');
  const [problem, setProblem] = useState<{ key: string; message: string } | null>(null);

  const {
    values: form,
    dirty,
    set,
    fill,
  } = useFormState('new', () => ({
    group: '',
    date: today(),
    /** Empty until chosen; then it follows the stock. */
    company: '',
    location: '',
    subLocation: '',
    remarks: '',
    challan: emptyChallanDetails(),
  }));
  const [none] = useState(() => []);
  const editor = useStockRows('new', none);
  const [newGroup, setNewGroup] = useState<string | null>(null);
  const { allowLeave, dialog } = useDiscardGuard((dirty || editor.rows.length > 0) && !create.isPending);
  useDefaultGroup(lookups, form.group, (group) => fill({ group }));

  const entries = useMemo(
    () =>
      (ledger.data ?? []).filter((entry) => entry.available_bags > 0 && refId(entry.company_group_id) === form.group),
    [ledger.data, form.group]
  );
  const stock = useMemo(
    () =>
      ledgerSources(entries, lookups).map((entry) => ({
        ...entry,
        grade: `${lookups.commodityName(entry.commodityId)} · ${entry.grade}`,
      })),
    [entries, lookups]
  );
  const has = (key: 'commodityId' | 'locationId') => (option: { value: string }) =>
    stock.some((entry) => entry[key] === option.value);
  const filters = useFieldFilters<StockSource>([
    {
      key: 'commodity',
      label: 'Commodity',
      options: lookups.commodityOptions.filter(has('commodityId')),
      of: (entry) => [entry.commodityId],
    },
    {
      key: 'grade',
      label: 'Grade',
      parent: 'commodity',
      options: ({ commodity }) => lookups.gradeOptionsFor(commodity),
      of: (entry) => [entry.gradeId],
    },
    {
      key: 'location',
      label: 'Location',
      options: lookups.locationOptions.filter(has('locationId')),
      of: (entry) => [entry.locationId],
    },
    {
      key: 'source',
      label: 'Source',
      options: Object.entries(STOCK_SOURCE_LABEL).map(([value, label]) => ({ value, label })),
      of: (entry) => [entry.source],
    },
  ]);
  const listed = filters.apply(without(stock, editor.rows));

  const firstCompany = editor.rows
    .map((row) => refId(entries.find((entry) => entry._id === row.ledger)?.company_id))
    .find(Boolean);
  const company = form.company || firstCompany || GROUP;
  const memberIds = lookups.raw.companyGroups.find((group) => group._id === form.group)?.company_ids ?? [];
  const bagWeight = bagWeightOf(editor.rows, entries, lookups.raw.bagTypeConfigs);

  const errorOf = (key: string) => (problem?.key === key ? problem.message : undefined);
  const change = (patch: Partial<typeof form>) => {
    setProblem(null);
    set(patch);
  };
  const changeChallan = (patch: Partial<ChallanDetailsValues>) => {
    setProblem(null);
    set((current) => ({ challan: { ...current.challan, ...patch } }));
  };

  const changeGroup = (group: string) => {
    change({ group, company: '' });
    editor.reset();
    filters.clear();
    setNewGroup(null);
  };

  const take = async (row: { ledger: string; bags: number; weight: number; date: string }, entry: StockSource) => {
    const failure = transferProblem(entry, row);
    if (failure) {
      toast.error(failure);
      return false;
    }
    const same = editor.rows.find((other) => other.ledger === row.ledger);
    // An entry goes on a challan once, so more of it adds to its row.
    if (same) editor.change(same.key, { bags: same.bags + row.bags, weight: same.weight + row.weight });
    else editor.add(row);
    return true;
  };

  /** What stops this from being saved, in the order it is asked for. */
  const findProblem = (): { step: Step; key: string; message: string } | null => {
    if (editor.rows.length === 0) return { step: 'stock', key: 'rows', message: 'Add stock first' };
    const over = overdrawn(editor.rows, stock);
    if (over) return { step: 'stock', key: 'rows', message: over };
    for (const row of editor.rows) {
      const entry = stock.find((item) => item.id === row.ledger);
      const message = entry && transferProblem(entry, row);
      if (message) return { step: 'stock', key: 'rows', message };
    }
    if (!form.location) return { step: 'destination', key: 'location', message: 'Select the location it goes to' };
    if (!form.subLocation) return { step: 'destination', key: 'subLocation', message: 'Select the sub-location' };
    const details = challanDetailsError(form.challan);
    return details && { step: 'truck', key: details[0], message: details[1] };
  };

  const next = async () => {
    const index = STEPS.findIndex(({ value }) => value === step);
    const failure = findProblem();
    // On the way to the last step only what has been asked so far has to be right.
    if (failure && STEPS.findIndex(({ value }) => value === failure.step) <= index) {
      setProblem(failure);
      setStep(failure.step);
      toast.error(failure.message);
      return;
    }
    if (step !== 'truck') {
      setProblem(null);
      setStep(STEPS[index + 1].value);
      return;
    }
    try {
      const challan = await create.mutateAsync({
        ...toChallanHeader(form.challan),
        remarks: form.remarks,
        date: form.date,
        to_company_group_id: form.group,
        ...(company !== GROUP && { to_company_id: company }),
        to_location_id: form.location,
        to_sub_location_id: form.subLocation,
        rows: editor.rows.map((row) => ({
          from_stock_ledger_id: row.ledger,
          bags: row.bags,
          weight: row.weight,
          date: row.date || form.date,
        })),
      });
      const count = challan.transfers.length;
      toast.success(`Challan ${challanNo(challan)} created`, {
        description: `${count} ${count === 1 ? 'transfer' : 'transfers'}`,
      });
      allowLeave();
      goBack();
    } catch (error) {
      toastApiError(error, 'Could not create the transfer');
    }
  };

  const { bags, weight } = editor.total;
  const subLocations = lookups.subLocationOptionsFor(form.location);

  return (
    <Screen>
      <Header title="New Transfer" onBack={goBack} />
      <Body key={step}>
        <EditModes modes={STEPS} value={step} onChange={setStep} />

        {step === 'stock' && (
          <>
            <Card>
              <View style={{ gap: theme.spacing.lg }}>
                <MasterSelect
                  module="company-group"
                  label="Company group"
                  required
                  hint="Stock stays in its group. Changing this clears what you picked."
                  value={form.group}
                  options={lookups.companyGroupOptions}
                  onChange={(group) => {
                    if (group === form.group) return;
                    if (editor.rows.length) setNewGroup(group);
                    else changeGroup(group);
                  }}
                />
                <Field label="Transfer date" required>
                  <DateField
                    value={form.date}
                    onChange={(date) => {
                      if (!date) return;
                      change({ date });
                      editor.rows.forEach((row) => editor.change(row.key, { date }));
                    }}
                  />
                </Field>
              </View>
            </Card>
            {editor.rows.length > 0 && (
              <RowList title="On the truck" mode="edit" rows={editor.rows} editor={editor} stock={stock} />
            )}
            {ledger.isError && !ledger.data ? (
              <ErrorState message={getErrorMessage(ledger.error)} onRetry={() => void ledger.refetch()} />
            ) : (
              <StockPicker
                title="Available stock"
                stock={listed}
                date={form.date}
                toolbar={
                  stock.length > 0 ? (
                    <View style={{ flexDirection: 'row' }}>
                      <FieldFilterButton filter={filters} found={listed.length} noun="entries" />
                    </View>
                  ) : undefined
                }
                loading={ledger.isLoading}
                empty={
                  !seesStock
                    ? 'Your role cannot see the inventory.'
                    : form.group
                      ? 'No stock matches.'
                      : 'Select a company group to see its stock.'
                }
                onTake={take}
              />
            )}
          </>
        )}

        {step === 'destination' && (
          <Card>
            <SectionHeader title="Destination" />
            <View style={{ gap: theme.spacing.lg }}>
              <DetailRow label="Company group" value={lookups.companyGroupName(form.group)} />
              <MasterSelect
                module="company"
                label="Company"
                hint="Starts as the company the stock comes from"
                value={company}
                options={[
                  { value: GROUP, label: 'No one company, the whole group' },
                  ...lookups.companyOptions.filter((option) => memberIds.includes(option.value)),
                ]}
                onChange={(value) => change({ company: value })}
              />
              <MasterSelect
                module="warehouse-location"
                label="Location"
                required
                value={form.location}
                options={lookups.locationOptions}
                onChange={(location) => change({ location, subLocation: '' })}
                onDefault={(location) => fill({ location })}
                error={errorOf('location')}
              />
              <Field label="Sub-location" required error={errorOf('subLocation')}>
                {form.location && subLocations.length === 0 ? (
                  <Input
                    value={form.subLocation}
                    onChangeText={(subLocation) => change({ subLocation })}
                    placeholder="Type its name"
                  />
                ) : (
                  <Select
                    value={form.subLocation}
                    options={subLocations}
                    onChange={(subLocation) => change({ subLocation })}
                    title="Sub-location"
                    placeholder={form.location ? 'Select' : 'Choose a location first'}
                    disabled={!form.location}
                  />
                )}
              </Field>
              <Field label="Remarks">
                <Input
                  value={form.remarks}
                  onChangeText={(remarks) => change({ remarks })}
                  multiline
                  placeholder="Optional"
                />
              </Field>
            </View>
          </Card>
        )}

        {step === 'truck' && (
          <ChallanFields
            values={form.challan}
            onChange={changeChallan}
            onDefault={(patch) => fill((current) => ({ challan: { ...current.challan, ...patch } }))}
            lookups={lookups}
            sheetWeight={weight}
            bagWeight={bagWeight}
            problem={problem && [problem.key as ChallanDetailsKey, problem.message]}
          />
        )}
      </Body>
      <SaveBar
        dirty={editor.rows.length > 0}
        saving={create.isPending}
        label={step === 'stock' ? 'Next: destination' : step === 'destination' ? 'Next: truck' : 'Create challan'}
        summary={`${editor.rows.length} ${editor.rows.length === 1 ? 'entry' : 'entries'} · ${formatNumber(bags)} bags · ${formatNumber(weight)} kg`}
        idle="Pick stock to start the transfer"
        onSave={() => void next()}
      />
      <ConfirmSheet
        open={newGroup !== null}
        onClose={() => setNewGroup(null)}
        onConfirm={() => newGroup && changeGroup(newGroup)}
        title="Change the company group?"
        description="Stock stays in its group, so what you picked is taken off the truck."
        confirmLabel="Change group"
      />
      {dialog}
    </Screen>
  );
}
