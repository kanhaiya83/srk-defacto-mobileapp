import axios from 'axios';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import {
  useCreateInitialStock,
  useInitialStock,
  useLotRefDuplicates,
  useUpdateInitialStock,
  type DuplicateLotRef,
  type InitialStockEntry,
  type OriginSource,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { LineCard } from '@/components/line-card';
import { TallyBar } from '@/components/tally-bar';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Field, Input, NumberInput } from '@/components/ui/field';
import { Callout } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { Select } from '@/components/ui/select';
import { ConfirmSheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { MasterSelect } from '@/features/masters/master-select';
import { FormMemos } from '@/features/memos/form-memos';
import { useMemoStage } from '@/features/memos/use-memo-stage';
import { useMasterLookups, type MasterLookups } from '@/features/operations/lookups';
import {
  entryTitle,
  lineNo,
  LOT_REF_MAX,
  newLine,
  ORIGINS,
  REMARKS_MAX,
  stockNo,
  stockProblem,
  usedOfLine,
  valuesFrom,
  withDefaults,
  type InitialStockValues,
  type LineValues,
  type StockProblem,
} from '@/features/stock/initial-stock';
import { useDebounced } from '@/hooks/use-debounced';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useFormState } from '@/hooks/use-form-state';
import { useFreshRecord } from '@/hooks/use-fresh-record';
import { useGoBack } from '@/hooks/use-go-back';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

/** Initial stock, new or existing: the old lot once, then a card for each grade. */
export default function InitialStockFormRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useInitialStock(id ?? '');
  const entry = useFreshRecord(existing, Boolean(id));

  if (!id || entry) return <InitialStockForm key={id ?? 'new'} entry={entry} />;
  return (
    <Screen>
      <Header title="Initial stock" />
      {existing.isError ? (
        <ErrorState message={getErrorMessage(existing.error)} onRetry={() => void existing.refetch()} />
      ) : (
        <Loading label="Loading initial stock…" />
      )}
    </Screen>
  );
}

const listOf = (duplicates: DuplicateLotRef[]) =>
  duplicates.map((other) => `${stockNo(other)} (${formatDate(other.date)})`).join(', ');

/** The entries the server says already have this lot number, when that is why it refused. */
const duplicatesFrom = (error: unknown): DuplicateLotRef[] | null =>
  axios.isAxiosError(error) && error.response?.status === 409 && error.response.data?.code === 'DUPLICATE_LOT_REF'
    ? (error.response.data.duplicates ?? [])
    : null;

function InitialStockForm({ entry }: { entry?: InitialStockEntry }) {
  const theme = useTheme();
  const goBack = useGoBack('/operations/initial-stock');
  const lookups = useMasterLookups();
  const create = useCreateInitialStock();
  const update = useUpdateInitialStock();
  const stage = useMemoStage();
  const isNew = !entry;

  const { values: form, dirty, set, fill } = useFormState<InitialStockValues>('form', () => valuesFrom(entry));
  const [open, setOpen] = useState<string | null>(form.lines.length === 1 ? form.lines[0].key : null);
  const [problem, setProblem] = useState<StockProblem | null>(null);
  const [removing, setRemoving] = useState<LineValues | null>(null);
  const [repeated, setRepeated] = useState<DuplicateLotRef[] | null>(null);
  const saving = create.isPending || update.isPending;
  const { allowLeave, dialog } = useDiscardGuard((dirty || stage.total > 0) && !saving);

  const typedRef = useDebounced(form.lot_ref, 400).trim();
  const { data: duplicates = [] } = useLotRefDuplicates(typedRef, entry?._id);
  const refChanged = typedRef.toLowerCase() !== (entry?.lot_ref ?? '').trim().toLowerCase();

  useEffect(() => {
    if (withDefaults(form.lines, form.commodity_id, lookups.raw) !== form.lines) {
      fill((current) => ({ lines: withDefaults(current.lines, current.commodity_id, lookups.raw) }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.lines, form.commodity_id, lookups.raw]);

  const errorOf = (key: keyof InitialStockValues) =>
    problem && !problem.line && problem.key === key ? problem.message : undefined;
  const change = (patch: Partial<InitialStockValues>) => {
    setProblem(null);
    set(patch);
  };
  const changeLine = (key: string, patch: Partial<LineValues>) => {
    setProblem(null);
    set((current) => ({ lines: current.lines.map((line) => (line.key === key ? { ...line, ...patch } : line)) }));
  };
  const addLine = () => {
    const line = newLine();
    set((current) => ({ lines: [...current.lines, line] }));
    setOpen(line.key);
  };
  const removeLine = (line: LineValues) => {
    stage.drop(line.key);
    set((current) => ({ lines: current.lines.filter((other) => other.key !== line.key) }));
    setProblem(null);
    setRemoving(null);
  };

  const save = async (repeatLotRef = false) => {
    const failure = stockProblem(form, entry?.lines);
    setProblem(failure);
    if (failure) {
      if (failure.line) setOpen(failure.line);
      toast.error(failure.message);
      return;
    }
    const { lines, ...header } = form;
    const shared = {
      lot_ref: header.lot_ref.trim(),
      source: header.source as OriginSource,
      confirm_duplicate_lot_ref: repeatLotRef || undefined,
      lines: lines.map((line) => ({
        _id: line._id,
        grade_id: line.grade_id,
        bag_type_id: line.bag_type_id,
        bags: Number(line.bags),
        weight: Number(line.weight),
        amount: Number(line.amount),
        remarks: line.remarks.trim() || undefined,
      })),
    };
    try {
      const saved = entry
        ? await update.mutateAsync({ id: entry._id, data: { ...shared, remarks: header.remarks.trim() } })
        : await create.mutateAsync({ ...header, ...shared, remarks: header.remarks.trim() || undefined });
      if (stage.total > 0) {
        // The memos of a grade added to a saved entry wait here too.
        await stage.flush(
          { scopeType: 'INITIAL_STOCK', id: saved._id, title: entryTitle(saved) },
          lines,
          lookups.gradeName
        );
      }
      toast.success(`${stockNo(saved)} ${entry ? 'updated' : 'created'}`);
      setRepeated(null);
      allowLeave();
      goBack();
    } catch (error) {
      const others = duplicatesFrom(error);
      setRepeated(others);
      if (!others) toastApiError(error, 'Could not save the initial stock');
    }
  };

  const title = entry ? entryTitle({ ...entry, lot_ref: form.lot_ref || entry.lot_ref }) : `Lot ${form.lot_ref}`.trim();
  const members = lookups.raw.companyGroups.find((group) => group._id === form.company_group_id)?.company_ids ?? [];
  const total = (key: 'bags' | 'weight' | 'amount') =>
    form.lines.reduce((sum, line) => sum + (Number(line[key]) || 0), 0);

  return (
    <Screen edges={['top']}>
      <Header
        title={entry ? `Edit ${stockNo(entry)}` : 'New Initial Stock'}
        subtitle="One old lot, with a card for each grade"
      />
      <Body>
        <Card>
          <SectionHeader title="Lot" />
          <View style={{ gap: theme.spacing.lg }}>
            <Field label="Lot number" required hint="The number it had before" error={errorOf('lot_ref')}>
              <Input
                value={form.lot_ref}
                onChangeText={(lot_ref) => change({ lot_ref })}
                maxLength={LOT_REF_MAX}
                autoCapitalize="characters"
                autoCorrect={false}
                placeholder="e.g. L-245"
              />
            </Field>
            {refChanged && duplicates.length > 0 && (
              <Callout
                tone="warning"
                title="This lot number is already used"
                description={`On ${listOf(duplicates)}. You can still save it.`}
              />
            )}
            <Field label="Where it came from" required error={errorOf('source')}>
              <Select
                value={form.source}
                options={ORIGINS}
                onChange={(source) => change({ source: source as OriginSource })}
                title="Where it came from"
              />
            </Field>
            {!isNew && (
              <Callout
                title="The date, company, commodity and warehouse are fixed"
                description="Use a stock transfer to move this stock."
              />
            )}
            <Field label="Date" required error={errorOf('date')}>
              <DateField value={form.date} onChange={(date) => change({ date })} disabled={!isNew} />
            </Field>
            <MasterSelect
              module="company-group"
              label="Company group"
              required
              value={form.company_group_id}
              options={lookups.companyGroupOptions}
              onChange={(company_group_id) => change({ company_group_id, company_id: '' })}
              onDefault={isNew ? (company_group_id) => fill({ company_group_id }) : undefined}
              disabled={!isNew}
              error={errorOf('company_group_id')}
            />
            <MasterSelect
              module="company"
              label="Company"
              required
              value={form.company_id}
              options={lookups.companyOptions.filter((option) => members.includes(option.value))}
              onChange={(company_id) => change({ company_id })}
              onDefault={isNew ? (company_id) => fill({ company_id }) : undefined}
              disabled={!isNew || !form.company_group_id}
              placeholder={form.company_group_id ? 'Select' : 'Choose a company group first'}
              error={errorOf('company_id')}
            />
            <MasterSelect
              module="commodity"
              label="Commodity"
              required
              value={form.commodity_id}
              options={lookups.commodityOptions}
              onChange={(commodity_id) =>
                commodity_id !== form.commodity_id &&
                // Grades belong to a commodity; the bags stay.
                change({ commodity_id, lines: form.lines.map((line) => ({ ...line, grade_id: '' })) })
              }
              onDefault={isNew ? (commodity_id) => fill({ commodity_id }) : undefined}
              disabled={!isNew}
              error={errorOf('commodity_id')}
            />
            <MasterSelect
              module="warehouse-location"
              label="Warehouse"
              required
              value={form.location_id}
              options={lookups.locationOptions}
              onChange={(location_id) => change({ location_id, sub_location_id: '' })}
              onDefault={isNew ? (location_id) => fill({ location_id }) : undefined}
              disabled={!isNew}
              error={errorOf('location_id')}
            />
            <Field label="Sub-location" required error={errorOf('sub_location_id')}>
              <Select
                value={form.sub_location_id}
                options={lookups.subLocationOptionsFor(form.location_id)}
                onChange={(sub_location_id) => change({ sub_location_id })}
                title="Sub-location"
                placeholder={form.location_id ? 'Select' : 'Choose a warehouse first'}
                disabled={!isNew || !form.location_id}
              />
            </Field>
            <Field label="Remarks">
              <Input
                value={form.remarks}
                onChangeText={(remarks) => change({ remarks })}
                maxLength={REMARKS_MAX}
                multiline
                placeholder="About the lot as a whole"
              />
            </Field>
          </View>
        </Card>

        <Card>
          <SectionHeader title="Lot memos" caption="For the whole lot. Each grade below can have its own." />
          <FormMemos scopeType="INITIAL_STOCK" recordId={entry?._id} title={title} stage={stage} />
        </Card>

        <SectionHeader
          title={`Grades (${form.lines.length})`}
          action={<Button label="Another grade" icon="add" size="sm" variant="outline" onPress={addLine} />}
        />
        {form.lines.map((line, index) => {
          const saved = entry?.lines.find((other) => other._id === line._id);
          const used = saved ? usedOfLine(saved) : { bags: 0, weight: 0 };
          const wrong = problem?.line === line.key ? problem : null;
          return (
            <LineCard
              key={line.key}
              index={index}
              name="grade"
              title={line.grade_id ? lookups.gradeName(line.grade_id) : 'New grade'}
              subtitle={[
                saved && `#${lineNo(entry!, saved)}`,
                line.bag_type_id ? lookups.bagConfigName(line.bag_type_id) : 'Bags not set',
              ]
                .filter(Boolean)
                .join(' · ')}
              badge={used.bags > 0 ? { label: `${formatNumber(used.bags)} bags used`, tone: 'warning' } : undefined}
              value={line.bags ? `${formatNumber(line.bags)} bags` : undefined}
              problem={wrong?.message}
              open={open === line.key}
              onToggle={() => setOpen(open === line.key ? null : line.key)}
              onRemove={
                form.lines.length > 1 && used.bags === 0
                  ? () => (stage.count(line.key) > 0 ? setRemoving(line) : removeLine(line))
                  : undefined
              }
            >
              <LineFields
                line={line}
                saved={Boolean(saved)}
                used={used}
                commodityId={form.commodity_id}
                lookups={lookups}
                problem={wrong}
                onChange={(patch) => changeLine(line.key, patch)}
              />
              <View style={{ gap: theme.spacing.sm }}>
                <Text variant="label">{line.grade_id ? `Memos for ${lookups.gradeName(line.grade_id)}` : 'Memos'}</Text>
                <FormMemos
                  scopeType="INITIAL_STOCK"
                  // A grade added just now is not on the entry yet: its memos wait for the save.
                  recordId={saved && entry?._id}
                  title={title}
                  stage={stage}
                  line={{ key: line.key, gradeId: line.grade_id, gradeName: lookups.gradeName(line.grade_id) }}
                />
                <SharedNote
                  others={form.lines.filter((other) => other !== line && other.grade_id === line.grade_id).length}
                  shown={Boolean(line.grade_id)}
                />
              </View>
            </LineCard>
          );
        })}
      </Body>
      <TallyBar
        items={[
          { label: 'Bags', value: formatNumber(total('bags')) },
          { label: 'Weight', value: `${formatNumber(total('weight'))} kg` },
          { label: 'Amount', value: formatCurrency(total('amount')) },
        ]}
      />
      <ActionBar>
        <Button label="Cancel" variant="outline" style={{ flex: 1 }} disabled={saving} onPress={goBack} />
        <Button
          label={isNew ? 'Create' : 'Save changes'}
          style={{ flex: 2 }}
          loading={saving}
          onPress={() => void save()}
        />
      </ActionBar>
      <ConfirmSheet
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && removeLine(removing)}
        title="Remove this grade?"
        description="It has photos or notes that are not saved yet. Removing the grade discards them."
        confirmLabel="Remove grade"
      />
      <ConfirmSheet
        open={repeated !== null}
        onClose={() => setRepeated(null)}
        onConfirm={() => void save(true)}
        loading={saving}
        icon="copy-outline"
        title="Lot number already used"
        description={`“${form.lot_ref.trim()}” is already on ${listOf(repeated ?? [])}. Save this entry with the same lot number anyway?`}
        confirmLabel="Save anyway"
        tone="primary"
      />
      {dialog}
    </Screen>
  );
}

function SharedNote({ others, shown }: { others: number; shown: boolean }) {
  if (!shown || others === 0) return null;
  return (
    <Text variant="caption" tone="muted">
      Shared with {others} other {others === 1 ? 'card' : 'cards'} of this grade.
    </Text>
  );
}

function LineFields({
  line,
  saved,
  used,
  commodityId,
  lookups,
  problem,
  onChange,
}: {
  line: LineValues;
  /** On the entry already, which fixes its grade and bags. */
  saved: boolean;
  used: { bags: number; weight: number };
  commodityId: string;
  lookups: MasterLookups;
  problem: StockProblem | null;
  onChange: (patch: Partial<LineValues>) => void;
}) {
  const errorOf = (key: keyof LineValues) => (problem?.key === key ? problem.message : undefined);
  const size = lookups.raw.bagTypeConfigs.find((config) => config._id === line.bag_type_id)?.bag_size_kg;
  const number = (key: 'bags' | 'weight' | 'amount', label: string, hint?: string) => (
    <Field label={label} required hint={hint} error={errorOf(key)}>
      <NumberInput integer={key === 'bags'} value={line[key]} onChangeValue={(value) => onChange({ [key]: value })} />
    </Field>
  );
  return (
    <>
      <MasterSelect
        module="grade"
        label="Grade"
        required
        value={line.grade_id}
        options={lookups.gradeOptionsFor(commodityId)}
        onChange={(grade_id) => onChange({ grade_id })}
        initial={{ commodity_id: commodityId }}
        disabled={saved || !commodityId}
        placeholder={commodityId ? 'Select' : 'Choose a commodity first'}
        error={errorOf('grade_id')}
      />
      <MasterSelect
        module="bag-type"
        label="Bag type"
        required
        value={line.bagType}
        options={lookups.bagTypeOptions}
        onChange={(bagType) => onChange({ bagType, bag_type_id: '' })}
        disabled={saved}
      />
      <MasterSelect
        module="bag-type-config"
        label="Bag configuration"
        required
        value={line.bag_type_id}
        options={lookups.bagConfigOptionsFor(line.bagType)}
        onChange={(bag_type_id) => onChange({ bag_type_id })}
        initial={{ bag_type_id: line.bagType }}
        disabled={saved || !line.bagType}
        placeholder={line.bagType ? 'Select' : 'Choose a bag type first'}
        error={errorOf('bag_type_id')}
      />
      {number('bags', 'Bags', used.bags > 0 ? `At least ${formatNumber(used.bags)}, already used` : undefined)}
      {number(
        'weight',
        'Total weight (kg)',
        used.weight > 0
          ? `At least ${formatNumber(used.weight)} kg, already used`
          : size && line.bags
            ? `About ${formatNumber(size * line.bags)} kg at ${formatNumber(size)} kg a bag`
            : undefined
      )}
      {number('amount', 'Total amount (₹)')}
      <Field label="Remarks">
        <Input
          value={line.remarks}
          onChangeText={(remarks) => onChange({ remarks })}
          maxLength={REMARKS_MAX}
          multiline
          placeholder="About this grade"
        />
      </Field>
    </>
  );
}
