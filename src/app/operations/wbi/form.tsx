import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  useCreateInwardWeighBridgeEntry,
  useInwardWeighBridgeEntries,
  useInwardWeighBridgeEntry,
  useUpdateInwardWeighBridgeEntry,
  type InwardWeighBridgeEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { EmptyState, ErrorState, Loading } from '@/components/ui/feedback';
import { Field, Input, NumberInput } from '@/components/ui/field';
import { Callout, SwitchRow } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { toast } from '@/components/ui/toast';
import { MasterMultiSelect, MasterSelect } from '@/features/masters/master-select';
import { FormMemos } from '@/features/memos/form-memos';
import { useMemoStage } from '@/features/memos/use-memo-stage';
import { useMasterLookups } from '@/features/operations/lookups';
import { formatVehicleNumber, isValidVehicleNumber, VEHICLE_FORMAT_HINT } from '@/features/operations/vehicle';
import { VehicleFields } from '@/features/operations/vehicle-fields';
import { canEditWbi, WBI_LOCKED } from '@/features/operations/wbi';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useFormState } from '@/hooks/use-form-state';
import { useGoBack } from '@/hooks/use-go-back';
import { useMasterDefault } from '@/hooks/use-master-default';
import { toastApiError } from '@/lib/api-error';
import { formatNumber, today } from '@/lib/format';
import { istDayOf } from '@/lib/ist-date';
import { useTheme } from '@/theme';

/**
 * Weigh bridge entry, new or existing.
 *
 * `mode=initial` is the weigh-in of a loaded truck. `mode=final` records its
 * empty weight and shows the gate details for checking. Once a GRN has been
 * made from the entry only the empty weight can still be added, so it always
 * opens that way.
 */
export default function WbiFormRoute() {
  const { id, mode } = useLocalSearchParams<{ id?: string; mode?: string }>();
  const existing = useInwardWeighBridgeEntry(id ?? '');
  const list = useInwardWeighBridgeEntries();
  const entry = existing.data;

  if (id ? entry : list.data) {
    if (entry && !canEditWbi(entry)) {
      return (
        <Screen>
          <Header title={`WBI ${entry.wbi_id}`} />
          <EmptyState icon="lock-closed-outline" title="This entry cannot be changed" description={WBI_LOCKED} />
        </Screen>
      );
    }
    return (
      <WbiForm
        key={id ?? 'new'}
        entry={entry}
        final={Boolean(entry) && (mode === 'final' || !entry!.is_mutable)}
        nextId={nextNumber(list.data ?? [])}
      />
    );
  }

  const failed = id ? existing : list;
  return (
    <Screen>
      <Header title="Weigh bridge entry" />
      {failed.isError ? (
        <ErrorState message={getErrorMessage(failed.error)} onRetry={() => void failed.refetch()} />
      ) : (
        <Loading label="Loading entry…" />
      )}
    </Screen>
  );
}

/** The next number in sequence. The server moves on if someone else takes it first. */
const nextNumber = (entries: InwardWeighBridgeEntry[]) =>
  String(1 + entries.reduce((max, entry) => Math.max(max, parseInt(entry.wbi_id, 10) || 0), 0));

const valuesOf = (entry: InwardWeighBridgeEntry | undefined, nextId: string) => ({
  wbi_id: entry?.wbi_id ?? nextId,
  date: entry?.date ? istDayOf(entry.date) : today(),
  vehicle_no: entry?.vehicle_no ?? '',
  driver_name: entry?.driver_name ?? '',
  mobile_no: entry?.mobile_no ?? '',
  drivers_license_no: entry?.drivers_license_no ?? '',
  rc_copy_no: entry?.rc_copy_no ?? '',
  weight_fully_loaded: (entry?.weight_fully_loaded ?? '') as number | '',
  empty_weight: (entry?.empty_weight || '') as number | '',
  source_location_id: entry?.source_location_id ?? '',
  weigh_bridge_id: entry?.weigh_bridge_id ?? '',
  slip_number: entry?.slip_number ?? '',
  no_weighbridge: entry?.no_weighbridge ?? false,
  commodity_ids: entry?.commodity_ids ?? [],
  total_bags: (entry?.total_bags ?? '') as number | '',
});

type Values = ReturnType<typeof valuesOf>;
type Problem = { key: keyof Values; message: string };

/** The first rule broken, in the order the fields appear. */
function firstProblem(form: Values, final: boolean): Problem | null {
  const weighed = !form.no_weighbridge;
  if (!final) {
    if (!form.source_location_id) return { key: 'source_location_id', message: 'Source location is required' };
    if (weighed && !form.weigh_bridge_id) return { key: 'weigh_bridge_id', message: 'Weigh bridge is required' };
    if (weighed && !form.slip_number) return { key: 'slip_number', message: 'Slip number is required' };
    if (form.commodity_ids.length === 0) return { key: 'commodity_ids', message: 'Choose at least one commodity' };
    if (!(Number(form.total_bags) > 0)) return { key: 'total_bags', message: 'Total bags must be more than 0' };
    if (weighed && !(Number(form.weight_fully_loaded) > 0)) {
      return { key: 'weight_fully_loaded', message: 'Loaded weight must be more than 0' };
    }
    if (!isValidVehicleNumber(form.vehicle_no)) {
      return { key: 'vehicle_no', message: `This is not a vehicle number. ${VEHICLE_FORMAT_HINT}` };
    }
  }
  if (final && weighed && !(Number(form.empty_weight) > 0)) {
    return { key: 'empty_weight', message: 'Empty weight must be more than 0' };
  }
  if (weighed && Number(form.empty_weight) >= Number(form.weight_fully_loaded)) {
    return final
      ? { key: 'empty_weight', message: 'Empty weight must be less than the loaded weight' }
      : { key: 'weight_fully_loaded', message: `Loaded weight must be more than the empty weight` };
  }
  return null;
}

function WbiForm({ entry, final, nextId }: { entry?: InwardWeighBridgeEntry; final: boolean; nextId: string }) {
  const theme = useTheme();
  const goBack = useGoBack(final ? '/operations/wbi-final' : '/operations/wbi-initial');
  const lookups = useMasterLookups();
  const create = useCreateInwardWeighBridgeEntry();
  const update = useUpdateInwardWeighBridgeEntry();
  const stage = useMemoStage();
  const { values: form, dirty, set, fill } = useFormState('form', () => valuesOf(entry, nextId));
  const [problem, setProblem] = useState<Problem | null>(null);
  const saving = create.isPending || update.isPending;
  const { allowLeave, dialog } = useDiscardGuard((dirty || stage.total > 0) && !saving);

  const isNew = !entry;
  const errorOf = (key: keyof Values) => (problem?.key === key ? problem.message : undefined);
  const change = (patch: Partial<Values>) => {
    set(patch);
    if (problem && problem.key in patch) setProblem(null);
  };

  // A list, so it is filled once when the default arrives, and not again if it is then cleared.
  const [defaulted, setDefaulted] = useState(false);
  useMasterDefault(
    lookups.raw.commodities,
    form.commodity_ids[0],
    (id) => {
      setDefaulted(true);
      fill({ commodity_ids: [id] });
    },
    isNew && !defaulted
  );

  const net =
    form.weight_fully_loaded !== '' && form.empty_weight !== ''
      ? Number(form.weight_fully_loaded) - Number(form.empty_weight)
      : null;

  const submit = async () => {
    const failure = firstProblem(form, final);
    setProblem(failure);
    if (failure) return toast.error(failure.message);

    const loaded = form.no_weighbridge ? 0 : Number(form.weight_fully_loaded);
    const empty = form.no_weighbridge ? 0 : Number(form.empty_weight || 0);
    const data = {
      ...form,
      vehicle_no: formatVehicleNumber(form.vehicle_no),
      total_bags: Number(form.total_bags),
      weight_fully_loaded: loaded,
      empty_weight: empty,
      net_weight: loaded - empty,
      images: entry?.images ?? [],
    };

    try {
      if (entry) {
        await update.mutateAsync({ id: entry._id, data });
        toast.success(`WBI ${entry.wbi_id} updated`);
      } else {
        const created = await create.mutateAsync(data as InwardWeighBridgeEntry);
        const title = `WBI ${created.wbi_id}`;
        if (stage.total > 0) await stage.flush({ scopeType: 'WBI', id: created._id, title });
        toast.success(`${title} created`);
      }
      allowLeave();
      goBack();
    } catch (error) {
      toastApiError(error, entry ? 'Could not update the entry' : 'Could not create the entry');
    }
  };

  return (
    <Screen edges={['top']}>
      <Header
        title={isNew ? 'New weigh-in' : `Edit WBI ${form.wbi_id}`}
        subtitle={final ? 'Record the empty weight' : 'Loaded vehicle at the gate'}
      />

      <Body>
        {final && entry && !entry.is_mutable && (
          <Callout
            title="Only the empty weight can be added"
            description="A GRN has been made from this entry, so its other details are fixed."
          />
        )}

        <Card>
          <SectionHeader title="Entry" />
          <View style={{ gap: theme.spacing.lg }}>
            {!final && (
              <SwitchRow
                label="No weigh bridge"
                description="The truck was not weighed. Its weights are recorded as 0."
                value={form.no_weighbridge}
                disabled={!isNew}
                onValueChange={(on) => {
                  setProblem(null);
                  set({ no_weighbridge: on, weigh_bridge_id: '', slip_number: '', weight_fully_loaded: '' });
                }}
              />
            )}

            <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
              <Field label="WBI ID" style={{ flex: 1 }}>
                <Input value={form.wbi_id} readOnly />
              </Field>
              <Field label="Date" required style={{ flex: 1.4 }}>
                <DateField
                  value={form.date}
                  onChange={(date) => change({ date })}
                  disabled={entry ? !entry.is_mutable : false}
                />
              </Field>
            </View>

            <MasterSelect
              module="source-location"
              label="Source location"
              required
              value={form.source_location_id}
              options={lookups.sourceLocationOptions}
              onChange={(id) => change({ source_location_id: id })}
              onDefault={isNew ? (id) => fill({ source_location_id: id }) : undefined}
              disabled={final}
              error={errorOf('source_location_id')}
            />

            {!form.no_weighbridge && (
              <>
                <MasterSelect
                  module="weigh-bridge"
                  label="Weigh bridge"
                  required
                  value={form.weigh_bridge_id}
                  options={lookups.weighBridgeOptions}
                  onChange={(id) => change({ weigh_bridge_id: id })}
                  onDefault={isNew ? (id) => fill({ weigh_bridge_id: id }) : undefined}
                  disabled={final}
                  error={errorOf('weigh_bridge_id')}
                />
                <Field label="Slip number" required error={errorOf('slip_number')}>
                  <Input
                    value={form.slip_number}
                    onChangeText={(slip_number) => change({ slip_number })}
                    readOnly={final}
                  />
                </Field>
              </>
            )}

            <MasterMultiSelect
              module="commodity"
              label="Commodities"
              required
              values={form.commodity_ids}
              options={lookups.commodityOptions}
              onChange={(commodity_ids) => change({ commodity_ids })}
              disabled={final}
              error={errorOf('commodity_ids')}
            />
          </View>
        </Card>

        <Card>
          <SectionHeader title="Bags and weight" />
          <View style={{ gap: theme.spacing.lg }}>
            <Field label="Total bags" required={!final} error={errorOf('total_bags')}>
              <NumberInput
                integer
                value={form.total_bags}
                onChangeValue={(total_bags) => change({ total_bags })}
                readOnly={final}
              />
            </Field>
            {!form.no_weighbridge && (
              <Field label="Loaded weight" required={!final} error={errorOf('weight_fully_loaded')}>
                <NumberInput
                  value={form.weight_fully_loaded}
                  onChangeValue={(weight_fully_loaded) => change({ weight_fully_loaded })}
                  suffix="kg"
                  readOnly={final}
                />
              </Field>
            )}
            {final && !form.no_weighbridge && (
              <Field label="Empty weight" required error={errorOf('empty_weight')}>
                <NumberInput
                  value={form.empty_weight}
                  onChangeValue={(empty_weight) => change({ empty_weight })}
                  suffix="kg"
                />
              </Field>
            )}
            {net !== null && net > 0 && (
              <Callout
                tone="success"
                icon="calculator-outline"
                title={`Net weight ${formatNumber(net)} kg`}
                description="Loaded minus empty"
              />
            )}
          </View>
        </Card>

        <Card>
          <SectionHeader title="Vehicle" caption={final ? undefined : 'Start typing to reuse a past vehicle'} />
          <VehicleFields values={form} onChange={change} history="wbi" disabled={final} error={errorOf('vehicle_no')} />
        </Card>

        <Card>
          <SectionHeader title="Photos, videos and notes" />
          <FormMemos scopeType="WBI" recordId={entry?._id} title={`WBI ${form.wbi_id}`} stage={stage} />
        </Card>
      </Body>

      <ActionBar>
        <Button label="Cancel" variant="outline" style={{ flex: 1 }} disabled={saving} onPress={goBack} />
        <Button
          label={isNew ? 'Create entry' : 'Save changes'}
          style={{ flex: 2 }}
          loading={saving}
          onPress={() => void submit()}
        />
      </ActionBar>
      {dialog}
    </Screen>
  );
}
