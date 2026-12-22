import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import {
  useCreateGenerateGrnEntry,
  useGenerateGrnEntries,
  useGenerateGrnEntry,
  useInwardWeighBridgeEntries,
  useUpdateGenerateGrnEntry,
  type GenerateGrnEntry,
  type InwardWeighBridgeEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { LineCard } from '@/components/line-card';
import { RecordPicker } from '@/components/record-picker';
import { TallyBar } from '@/components/tally-bar';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { EmptyState, ErrorState, Loading } from '@/components/ui/feedback';
import { Field, Input, NumberInput } from '@/components/ui/field';
import { Callout, CheckboxRow } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { Select } from '@/components/ui/select';
import { ConfirmSheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { MasterSelect } from '@/features/masters/master-select';
import { FormMemos } from '@/features/memos/form-memos';
import { useMemoStage, type MemoStage } from '@/features/memos/use-memo-stage';
import {
  bagsUsedIn,
  bagTypeOf,
  duplicateLines,
  GRN_LOCKED,
  grnProblem,
  newLine,
  withDefaults,
  type GrnLine,
  type GrnProblem,
} from '@/features/operations/grn';
import { useMasterLookups, type MasterLookups } from '@/features/operations/lookups';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useFormState } from '@/hooks/use-form-state';
import { useFreshRecord } from '@/hooks/use-fresh-record';
import { useGoBack } from '@/hooks/use-go-back';
import { toastApiError } from '@/lib/api-error';
import { formatDate, formatNumber, today } from '@/lib/format';
import { istDayOf } from '@/lib/ist-date';
import { useTheme } from '@/theme';

/**
 * GRN entry, new or existing.
 *
 * The unload is described one line at a time: which grade went where, in what
 * bag, how many bags. The bag tally stays above the buttons, because "have I
 * accounted for every bag on the truck?" is what the operator is answering.
 */
export default function GrnFormRoute() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = useGenerateGrnEntry(id ?? '');
  const grn = useFreshRecord(existing, Boolean(id));
  const list = useGenerateGrnEntries();
  const wbis = useInwardWeighBridgeEntries();
  const failed = [id ? existing : list, wbis].find((query) => query.isError);

  if (wbis.data && (id ? grn : list.data)) {
    if (grn && !(grn.is_mutable ?? true)) {
      return (
        <Screen>
          <Header title={`GRN ${grn.grn_id}`} />
          <EmptyState icon="lock-closed-outline" title="This GRN cannot be changed" description={GRN_LOCKED} />
        </Screen>
      );
    }
    return <GrnForm key={id ?? 'new'} grn={grn} grns={list.data ?? []} wbis={wbis.data} />;
  }

  return (
    <Screen>
      <Header title="GRN" />
      {failed ? (
        <ErrorState message={getErrorMessage(failed.error)} onRetry={() => void failed.refetch()} />
      ) : (
        <Loading label="Loading GRN…" />
      )}
    </Screen>
  );
}

function GrnForm({
  grn,
  grns,
  wbis,
}: {
  grn?: GenerateGrnEntry;
  grns: GenerateGrnEntry[];
  wbis: InwardWeighBridgeEntry[];
}) {
  const theme = useTheme();
  const goBack = useGoBack('/operations/grn');
  const lookups = useMasterLookups();
  const create = useCreateGenerateGrnEntry();
  const update = useUpdateGenerateGrnEntry();
  const stage = useMemoStage();
  const isNew = !grn;

  const {
    values: form,
    dirty,
    set,
    fill,
  } = useFormState('form', () => ({
    // The server moves on to the next free number if this one is taken first.
    grn_id: grn?.grn_id ?? String(1 + grns.reduce((max, item) => Math.max(max, parseInt(item.grn_id, 10) || 0), 1)),
    wbi_id: grn?.wbi_id ?? '',
    date: grn?.date ? istDayOf(grn.date) : today(),
    total_bags: grn?.total_bags ?? 0,
    entries: grn?.entries ?? [newLine()],
  }));
  const [open, setOpen] = useState<string | null>(form.entries[0]?._id ?? null);
  const [problem, setProblem] = useState<GrnProblem | null>(null);
  // A GRN cannot exist without a weigh-in, so ask for it first.
  const [picking, setPicking] = useState(isNew);
  const [removing, setRemoving] = useState<GrnLine | null>(null);
  const saving = create.isPending || update.isPending;
  const { allowLeave, dialog } = useDiscardGuard((dirty || stage.total > 0) && !saving);

  const wbi = wbis.find((item) => item.wbi_id === form.wbi_id);
  const onTruck = form.wbi_id ? (wbi?.commodity_ids ?? []) : undefined;
  const oneCommodity = onTruck?.length === 1;
  const used = bagsUsedIn(form);
  const remaining = form.total_bags - used;
  const duplicates = duplicateLines(form.entries);

  // A field a change has emptied (the grade, after another commodity) gets its default again.
  useEffect(() => {
    if (isNew && withDefaults(form.entries, lookups.raw, onTruck) !== form.entries) {
      fill((current) => ({ entries: withDefaults(current.entries, lookups.raw, onTruck) }));
    }
    // `onTruck` follows from the weigh-in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew, form.entries, form.wbi_id, lookups.raw]);

  const selectWbi = (item: InwardWeighBridgeEntry) => {
    const ids = item.commodity_ids ?? [];
    set((current) => ({
      wbi_id: item.wbi_id,
      total_bags: item.total_bags,
      entries: current.entries.map((line) => {
        const commodity_id = ids.length === 1 ? ids[0] : ids.includes(line.commodity_id) ? line.commodity_id : '';
        return { ...line, commodity_id, grade_id: commodity_id === line.commodity_id ? line.grade_id : '' };
      }),
    }));
    setProblem(null);
    setPicking(false);
  };

  const changeLine = (lineId: string, patch: Partial<GrnLine>) => {
    setProblem(null);
    set((current) => ({
      entries: current.entries.map((line) => (line._id === lineId ? { ...line, ...patch } : line)),
    }));
  };

  const addLine = () => {
    const [first] = grn?.entries ?? [];
    const line = newLine({
      commodity_id: oneCommodity ? onTruck![0] : (form.entries[0]?.commodity_id ?? ''),
      // On a saved GRN the next line is most often more of the same.
      ...(first && {
        grade_id: first.grade_id,
        bag_type_id: first.bag_type_id,
        base_bag_type_id: first.base_bag_type_id,
      }),
    });
    set((current) => ({ entries: [...current.entries, line] }));
    setOpen(line._id);
  };

  const removeLine = (line: GrnLine) => {
    stage.drop(line._id);
    set((current) => ({ entries: current.entries.filter((other) => other._id !== line._id) }));
    setProblem(null);
    setRemoving(null);
  };

  const submit = async () => {
    const failure = grnProblem(
      form,
      wbi,
      lookups.commodityName,
      grn?.entries.map((line) => line._id)
    );
    setProblem(failure);
    if (failure) {
      if (failure.line) setOpen(failure.line);
      return toast.error(failure.message);
    }
    const data = {
      ...form,
      is_mutable: grn?.is_mutable ?? true,
      is_deletable: grn?.is_deletable ?? true,
    } as unknown as GenerateGrnEntry;
    try {
      if (grn) {
        await update.mutateAsync({ id: grn._id, data });
        toast.success(`GRN ${grn.grn_id} updated`);
      } else {
        const created = await create.mutateAsync(data);
        const title = `GRN ${created.grn_id}`;
        if (stage.total > 0) {
          const lines = form.entries.map((line) => ({ key: line._id, grade_id: line.grade_id }));
          await stage.flush({ scopeType: 'GRN', id: created._id, title }, lines, lookups.gradeName);
        }
        toast.success(`${title} created`);
      }
      allowLeave();
      goBack();
    } catch (error) {
      toastApiError(error, grn ? 'Could not update the GRN' : 'Could not create the GRN');
    }
  };

  const available = wbis.filter(
    (item) =>
      (item.commodity_ids?.length ?? 0) > 0 &&
      (item.wbi_id === form.wbi_id || !grns.some((other) => other.wbi_id === item.wbi_id))
  );

  return (
    <Screen edges={['top']}>
      <Header
        title={isNew ? 'New GRN' : `Edit GRN ${form.grn_id}`}
        subtitle={form.wbi_id ? `Against WBI ${form.wbi_id}` : 'Select a weigh-in to begin'}
      />

      <Body>
        <Card>
          <SectionHeader title="Details" />
          <View style={{ gap: theme.spacing.lg }}>
            <Field label="WBI" required error={problem?.key === 'wbi_id' ? problem.message : undefined}>
              <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                <Input
                  value={
                    form.wbi_id ? [`WBI ${form.wbi_id}`, wbi?.vehicle_no].filter(Boolean).join(' · ') : 'Not selected'
                  }
                  readOnly
                  style={{ flex: 1 }}
                />
                {isNew && (
                  <Button
                    label={form.wbi_id ? 'Change' : 'Select'}
                    accessibilityLabel={form.wbi_id ? 'Change WBI' : 'Select WBI'}
                    variant="outline"
                    onPress={() => setPicking(true)}
                  />
                )}
              </View>
            </Field>
            <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
              <Field label="GRN ID" style={{ flex: 1 }}>
                <Input value={form.grn_id} readOnly />
              </Field>
              <Field
                label="Date"
                required
                style={{ flex: 1.4 }}
                error={problem?.key === 'date' ? problem.message : undefined}
              >
                <DateField
                  value={form.date}
                  onChange={(date) => {
                    set({ date });
                    if (problem?.key === 'date') setProblem(null);
                  }}
                />
              </Field>
            </View>
          </View>
        </Card>

        {!!form.wbi_id && (
          <Card>
            <SectionHeader
              title="Truck memos"
              caption="Photos, videos and notes for the whole truck. Each entry below can have its own."
            />
            <FormMemos scopeType="GRN" recordId={grn?._id} title={`GRN ${form.grn_id}`} stage={stage} />
          </Card>
        )}

        <SectionHeader
          title="Entries"
          caption={`${form.entries.length} ${form.entries.length === 1 ? 'entry' : 'entries'}`}
          action={<Button label="Add entry" icon="add" size="sm" variant="outline" onPress={addLine} />}
        />

        {form.entries.map((line, index) => (
          <LineCard
            key={line._id}
            index={index}
            title={
              line.grade_id
                ? `${lookups.commodityName(line.commodity_id)} · ${lookups.gradeName(line.grade_id)}`
                : line.commodity_id
                  ? lookups.commodityName(line.commodity_id)
                  : 'New entry'
            }
            subtitle={
              line.location_id
                ? [
                    lookups.locationName(line.location_id),
                    line.sub_location_id && lookups.subLocationName(line.location_id, line.sub_location_id),
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : 'Location not set'
            }
            value={line.bags_used ? `${formatNumber(line.bags_used)} bags` : undefined}
            problem={
              duplicates.includes(line._id)
                ? 'Same commodity, grade and place as another entry'
                : problem?.line === line._id
                  ? problem.message
                  : undefined
            }
            open={open === line._id}
            onToggle={() => setOpen(open === line._id ? null : line._id)}
            onRemove={() => (stage.count(line._id) > 0 ? setRemoving(line) : removeLine(line))}
          >
            <LineFields
              line={line}
              problem={problem?.line === line._id ? problem : null}
              lookups={lookups}
              onTruck={onTruck}
              onChange={(patch) => changeLine(line._id, patch)}
              tooManyBags={remaining < 0}
              isSaved={Boolean(grn?.entries.some((saved) => saved._id === line._id))}
            />
            <LineMemos
              line={line}
              others={form.entries.filter((other) => other !== line && other.grade_id === line.grade_id).length}
              lookups={lookups}
              recordId={grn?._id}
              title={`GRN ${form.grn_id}`}
              stage={stage}
            />
          </LineCard>
        ))}

        {form.entries.length === 0 && (
          <Callout title="No entries yet" description="Add one for each grade that was unloaded." />
        )}
      </Body>

      <TallyBar
        items={[
          { label: 'WBI bags', value: formatNumber(form.total_bags) },
          { label: 'Used', value: formatNumber(used) },
          {
            label: 'Remaining',
            value: formatNumber(remaining),
            tone: remaining < 0 ? 'danger' : remaining === 0 ? 'success' : 'warning',
          },
        ]}
      />
      <ActionBar>
        <Button label="Cancel" variant="outline" style={{ flex: 1 }} disabled={saving} onPress={goBack} />
        <Button
          label={isNew ? 'Create GRN' : 'Save changes'}
          style={{ flex: 2 }}
          loading={saving}
          onPress={() => void submit()}
        />
      </ActionBar>

      <RecordPicker
        open={picking}
        onClose={() => setPicking(false)}
        title="Select a WBI"
        subtitle="Weigh-ins that have no GRN yet"
        items={[...available].reverse()}
        searchPlaceholder="Search WBI, vehicle, source…"
        emptyTitle="Nothing to receive"
        emptyDescription="Every weigh-in already has a GRN."
        row={(item) => ({
          title: `WBI ${item.wbi_id}`,
          value: `${formatNumber(item.total_bags)} bags`,
          lines: [
            [item.vehicle_no, lookups.sourceLocationName(item.source_location_id), formatDate(item.date)]
              .filter(Boolean)
              .join(' · '),
            [
              item.commodity_ids.map((id) => lookups.commodityName(id)).join(', '),
              item.no_weighbridge
                ? 'No weigh bridge'
                : item.empty_weight > 0
                  ? `Net ${formatNumber(item.net_weight)} kg`
                  : 'Not weighed empty yet',
            ].join(' · '),
          ],
        })}
        onPick={selectWbi}
      />
      <ConfirmSheet
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => removing && removeLine(removing)}
        title="Remove this entry?"
        description="It has photos or notes that are not saved yet. Removing the entry discards them."
        confirmLabel="Remove entry"
      />
      {dialog}
    </Screen>
  );
}

function LineFields({
  line,
  problem,
  lookups,
  onTruck,
  onChange,
  tooManyBags,
  isSaved,
}: {
  line: GrnLine;
  problem: GrnProblem | null;
  lookups: MasterLookups;
  /** Commodities the truck carries, once a weigh-in is chosen. */
  onTruck?: string[];
  onChange: (patch: Partial<GrnLine>) => void;
  tooManyBags: boolean;
  isSaved: boolean;
}) {
  const errorOf = (key: keyof GrnLine) => (problem?.key === key ? problem.message : undefined);
  const bagType = bagTypeOf(line, lookups.raw.bagTypeConfigs);
  return (
    <>
      <MasterSelect
        module="commodity"
        label="Commodity"
        required
        value={line.commodity_id}
        options={
          onTruck
            ? lookups.commodityOptions.filter((option) => onTruck.includes(option.value))
            : lookups.commodityOptions
        }
        onChange={(commodity_id) => onChange({ commodity_id, grade_id: '' })}
        disabled={onTruck?.length === 1}
        // A weigh-in decides which commodities there are.
        noCreate={Boolean(onTruck)}
        error={errorOf('commodity_id')}
      />
      <MasterSelect
        module="grade"
        label="Grade"
        required
        value={line.grade_id}
        options={lookups.gradeOptionsFor(line.commodity_id)}
        onChange={(grade_id) => onChange({ grade_id })}
        initial={{ commodity_id: line.commodity_id }}
        disabled={!line.commodity_id}
        placeholder={line.commodity_id ? 'Select' : 'Choose a commodity first'}
        error={errorOf('grade_id')}
      />
      <MasterSelect
        module="bag-type"
        label="Bag type"
        required
        value={bagType}
        options={lookups.bagTypeOptions}
        onChange={(base_bag_type_id) => onChange({ base_bag_type_id, bag_type_id: '' })}
      />
      <MasterSelect
        module="bag-type-config"
        label="Bag configuration"
        required
        hint="The size and own weight of the bags"
        value={line.bag_type_id}
        options={lookups.bagConfigOptionsFor(bagType)}
        onChange={(bag_type_id) => onChange({ bag_type_id })}
        initial={{ bag_type_id: bagType }}
        disabled={!bagType}
        placeholder={bagType ? 'Select' : 'Choose a bag type first'}
        error={errorOf('bag_type_id')}
      />
      <Field
        label="Number of bags"
        required
        error={errorOf('bags_used') ?? (tooManyBags ? 'More bags than the WBI has' : undefined)}
      >
        <NumberInput
          integer
          value={line.bags_used || ''}
          onChangeValue={(value) => onChange({ bags_used: Number(value || 0) })}
        />
      </Field>
      <MasterSelect
        module="warehouse-location"
        label="Location"
        required
        value={line.location_id}
        options={lookups.locationOptions}
        onChange={(location_id) => onChange({ location_id, sub_location_id: '' })}
        error={errorOf('location_id')}
      />
      <Field label="Sub-location" required error={errorOf('sub_location_id')}>
        <Select
          value={line.sub_location_id}
          options={lookups.subLocationOptionsFor(line.location_id)}
          onChange={(sub_location_id) => onChange({ sub_location_id })}
          title="Sub-location"
          placeholder={line.location_id ? 'Select' : 'Choose a location first'}
          disabled={!line.location_id}
          error={Boolean(errorOf('sub_location_id'))}
        />
      </Field>
      <CheckboxRow
        label="Sample collected"
        checked={line.sample_collected}
        onChange={(sample_collected) =>
          onChange({ sample_collected, ...(sample_collected && { sample_not_collected_reason: '' }) })
        }
      />
      {!line.sample_collected && (
        <Field label="Why no sample was collected" required={!isSaved} error={errorOf('sample_not_collected_reason')}>
          <Input
            value={line.sample_not_collected_reason ?? ''}
            onChangeText={(value) => onChange({ sample_not_collected_reason: value })}
          />
        </Field>
      )}
      <Field label="Remarks">
        <Input value={line.remarks ?? ''} onChangeText={(remarks) => onChange({ remarks })} />
      </Field>
    </>
  );
}

function LineMemos({
  line,
  others,
  lookups,
  recordId,
  title,
  stage,
}: {
  line: GrnLine;
  /** How many other lines are of the same grade, and so show the same memos. */
  others: number;
  lookups: MasterLookups;
  recordId?: string;
  title: string;
  stage: MemoStage;
}) {
  const theme = useTheme();
  const gradeName = line.grade_id ? lookups.gradeName(line.grade_id) : '';
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text variant="label">{gradeName ? `Memos for ${gradeName}` : 'Memos'}</Text>
      <FormMemos
        scopeType="GRN"
        recordId={recordId}
        title={title}
        stage={stage}
        line={{ key: line._id, gradeId: line.grade_id, gradeName }}
      />
      {others > 0 && !!line.grade_id && (
        <Text variant="caption" tone="muted">
          Shared with {others} other {others === 1 ? 'entry' : 'entries'} of this grade.
        </Text>
      )}
    </View>
  );
}
