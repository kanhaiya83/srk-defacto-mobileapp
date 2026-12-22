import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  useCreateOutwardWeighBridgeEntry,
  useOutwards,
  useOutwardWeighBridgeEntries,
  useOutwardWeighBridgeEntry,
  useUpdateOutwardWeighBridgeEntry,
  type OutwardWeighBridgeEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { EmptyState, ErrorState, Loading } from '@/components/ui/feedback';
import { Field, Input, NumberInput } from '@/components/ui/field';
import { Callout } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { Select } from '@/components/ui/select';
import { toast } from '@/components/ui/toast';
import { FormMemos } from '@/features/memos/form-memos';
import { useMemoStage } from '@/features/memos/use-memo-stage';
import { formatVehicleNumber } from '@/features/operations/vehicle';
import { VehicleFields } from '@/features/operations/vehicle-fields';
import {
  freeOutwards,
  nextWboId,
  outwardOption,
  WBO_LOCKED,
  wboProblem,
  wboValues,
  type WboProblem,
  type WboValues,
} from '@/features/outward/wbo';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useFormState } from '@/hooks/use-form-state';
import { useFreshRecord } from '@/hooks/use-fresh-record';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

/**
 * Outward weigh bridge entry. A truck is weighed empty when it arrives, which
 * makes the entry; `mode=loaded` later gives it an outward and a loaded weight.
 */
export default function WboFormRoute() {
  const { id, mode } = useLocalSearchParams<{ id?: string; mode?: string }>();
  const existing = useOutwardWeighBridgeEntry(id ?? '');
  const entry = useFreshRecord(existing, Boolean(id));
  const list = useOutwardWeighBridgeEntries();

  if (entry && !entry.is_mutable) {
    return (
      <Screen>
        <Header title={`WBO ${entry.wbo_id}`} />
        <EmptyState icon="lock-closed-outline" title="This entry cannot be changed" description={WBO_LOCKED} />
      </Screen>
    );
  }
  if (list.data && (!id || entry)) {
    return <WboForm key={id ?? 'new'} entry={entry} entries={list.data} loaded={Boolean(entry) && mode === 'loaded'} />;
  }
  const failed = existing.isError ? existing : list;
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

function WboForm({
  entry,
  entries,
  loaded,
}: {
  entry?: OutwardWeighBridgeEntry;
  entries: OutwardWeighBridgeEntry[];
  loaded: boolean;
}) {
  const theme = useTheme();
  const goBack = useGoBack(loaded ? '/operations/wbo-loaded' : '/operations/wbo-empty');
  const { can } = usePermissions();
  const create = useCreateOutwardWeighBridgeEntry();
  const update = useUpdateOutwardWeighBridgeEntry();
  const stage = useMemoStage();
  const { values: form, dirty, set } = useFormState('form', () => wboValues(entry, nextWboId(entries)));
  const [problem, setProblem] = useState<WboProblem | null>(null);
  const saving = create.isPending || update.isPending;
  const { allowLeave, dialog } = useDiscardGuard((dirty || stage.total > 0) && !saving);

  const outwards = useOutwards(undefined, loaded && can('outward:read'));
  const free = freeOutwards(outwards.data ?? [], entries, entry?._id);
  const outward = free.find((item) => item._id === form.outward_id);

  const errorOf = (key: keyof WboValues) => (problem?.key === key ? problem.message : undefined);
  const change = (patch: Partial<WboValues>) => {
    set(patch);
    if (problem && problem.key in patch) setProblem(null);
  };

  const net =
    form.weight_fully_loaded !== '' && form.empty_weight !== '' ? form.weight_fully_loaded - form.empty_weight : null;

  const submit = async () => {
    const failure = wboProblem(form, loaded, outward);
    setProblem(failure);
    if (failure) return toast.error(failure.message);
    const { wbo_id, outward_id, weight_fully_loaded, ...rest } = form;
    const data = {
      ...rest,
      slip_number: form.slip_number.trim(),
      vehicle_no: form.vehicle_no ? formatVehicleNumber(form.vehicle_no) : '',
      empty_weight: Number(form.empty_weight),
    };
    try {
      if (entry) {
        await update.mutateAsync({
          id: entry._id,
          data: loaded ? { ...data, outward_id, weight_fully_loaded: Number(weight_fully_loaded) } : data,
        });
        toast.success(
          `WBO ${entry.wbo_id} updated`,
          loaded ? { description: `Net ${formatNumber(net)} kg` } : undefined
        );
      } else {
        const created = await create.mutateAsync({
          ...data,
          wbo_id,
          outward_id: undefined,
          images: [],
          is_mutable: true,
          is_deletable: true,
        });
        const title = `WBO ${created.wbo_id}`;
        if (stage.total > 0) await stage.flush({ scopeType: 'WBO', id: created._id, title });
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
        title={!entry ? 'New weigh-in' : loaded ? `Load WBO ${form.wbo_id}` : `Edit WBO ${form.wbo_id}`}
        subtitle={loaded ? 'Outward and loaded weight' : 'Empty vehicle, before loading'}
      />
      <Body>
        <Card>
          <SectionHeader title="Entry" />
          <View style={{ gap: theme.spacing.lg }}>
            {loaded && (
              <Field label="Outward" required error={errorOf('outward_id')}>
                <Select
                  title="Outward"
                  value={form.outward_id}
                  options={free.map(outwardOption)}
                  onChange={(outward_id) => change({ outward_id })}
                  placeholder="Select outward"
                  error={Boolean(errorOf('outward_id'))}
                  emptyText={
                    outwards.isLoading ? 'Loading outwards…' : 'Every outward already has a weigh bridge entry'
                  }
                />
              </Field>
            )}
            <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
              <Field label="WBO ID" style={{ flex: 1 }}>
                <Input value={form.wbo_id} readOnly />
              </Field>
              <Field label="Date" required error={errorOf('date')} style={{ flex: 1.4 }}>
                <DateField value={form.date} onChange={(date) => date && change({ date })} />
              </Field>
            </View>
            <Field label="Slip number" required error={errorOf('slip_number')}>
              <Input value={form.slip_number} onChangeText={(slip_number) => change({ slip_number })} />
            </Field>
          </View>
        </Card>

        <Card>
          <SectionHeader title="Weight" />
          <View style={{ gap: theme.spacing.lg }}>
            <Field label="Empty weight" required={!loaded} error={errorOf('empty_weight')}>
              <NumberInput
                value={form.empty_weight}
                onChangeValue={(empty_weight) => change({ empty_weight })}
                suffix="kg"
                readOnly={loaded}
              />
            </Field>
            {loaded && (
              <Field label="Loaded weight" required error={errorOf('weight_fully_loaded')}>
                <NumberInput
                  value={form.weight_fully_loaded}
                  onChangeValue={(weight_fully_loaded) => change({ weight_fully_loaded })}
                  suffix="kg"
                />
              </Field>
            )}
            {net !== null && net > 0 && (
              <Callout
                tone="success"
                icon="calculator-outline"
                title={`Net weight ${formatNumber(net)} kg`}
                description={
                  outward
                    ? `Loaded minus empty. The outward has ${formatNumber(outward.total_weight)} kg.`
                    : 'Loaded minus empty'
                }
              />
            )}
          </View>
        </Card>

        <Card>
          <SectionHeader title="Vehicle" caption={entry ? undefined : 'Start typing to reuse a past vehicle'} />
          <VehicleFields values={form} onChange={change} history="wbo" error={errorOf('vehicle_no')} />
        </Card>

        <Card>
          <SectionHeader title="Photos, videos and notes" />
          <FormMemos scopeType="WBO" recordId={entry?._id} title={`WBO ${form.wbo_id}`} stage={stage} />
        </Card>
      </Body>
      <ActionBar>
        <Button label="Cancel" variant="outline" style={{ flex: 1 }} disabled={saving} onPress={goBack} />
        <Button
          label={!entry ? 'Create entry' : loaded ? 'Save loaded weight' : 'Save changes'}
          style={{ flex: 2 }}
          loading={saving}
          onPress={() => void submit()}
        />
      </ActionBar>
      {dialog}
    </Screen>
  );
}
