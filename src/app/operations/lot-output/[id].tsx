import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useScopeMemos } from '@/api/memo-api';
import { useCompleteLot, useLot, usePreLot, useUpdateLot, type Lot, type LotOutput } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ProgressBar } from '@/components/progress-bar';
import { SummaryStrip } from '@/components/summary-strip';
import { Badge } from '@/components/ui/badge';
import { Button, IconButton } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Field, NumberInput } from '@/components/ui/field';
import { Accordion, Callout, DetailRow } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { ConfirmSheet, Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { ScopeMemos } from '@/features/memos/scope-memos';
import { InputMemosButton } from '@/features/memos/stock-memos';
import { useMasterLookups } from '@/features/operations/lookups';
import { preLotNoOf, statusBadge } from '@/features/stock/lot-figures';
import { LotHistory } from '@/features/stock/lot-history';
import {
  balanceAmounts,
  completionBlockers,
  gradesOfLot,
  outputPayload,
  outputsOf,
  totalsByGrade,
  weightOf,
  withGradeRate,
} from '@/features/stock/lot-output';
import { OutputSheet } from '@/features/stock/output-sheet';
import { ledgerSources, preLotSources } from '@/features/stock/rows';
import { StockTags } from '@/features/stock/stock-tags';
import { useFreshRecord } from '@/hooks/use-fresh-record';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatDate, formatNumber, refId } from '@/lib/format';
import { istDayOf } from '@/lib/ist-date';
import { lotStatus } from '@/lib/lot-status';
import { useTheme } from '@/theme';

/** What came out of a lot. Every change is saved as it is made, as in the web client. */
export default function LotOutputRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goBack = useGoBack('/operations/lot-output');
  const query = useLot(id);
  const lot = useFreshRecord(query, true);
  if (lot) return <LotOutputScreen key={id} initial={lot} goBack={goBack} />;
  return (
    <Screen>
      <Header title="Lot output" onBack={goBack} />
      {query.isError ? (
        <ErrorState message={getErrorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : (
        <Loading label="Loading lot…" />
      )}
    </Screen>
  );
}

const kg = (weight: number) => `${formatNumber(weight)} kg`;

function LotOutputScreen({ initial, goBack }: { initial: Lot; goBack: () => void }) {
  const theme = useTheme();
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const update = useUpdateLot();
  const complete = useCompleteLot();
  // As the server last saved it; a change that is refused never shows.
  const [lot, setLot] = useState(initial);
  const [editing, setEditing] = useState<{ index: number | null } | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [pricing, setPricing] = useState<string | null>(null);
  const [completing, setCompleting] = useState(false);

  const readOnly = lot.is_complete || !can('lot:update');
  const outputs = outputsOf(lot);
  const commodityId = refId(lot.commodity_id);
  const { data: preLot } = usePreLot(can('prelot:read') ? refId(lot.prelot_id) : '');
  const stock = preLot
    ? preLotSources(preLot, lookups)
    : ledgerSources(
        lot.inputs.map((input) => input.stock_ledger_id).filter((entry) => typeof entry === 'object'),
        lookups
      );
  const { data: memos } = useScopeMemos('LOT', lot._id);
  const memosOf = (gradeId: string) =>
    (memos?.memos ?? []).filter((memo) => !memo.grade_id || memo.grade_id === gradeId).length;

  const into = {
    bags: lot.total_input_bags ?? 0,
    weight: lot.total_input_weight ?? 0,
    amount: lot.total_input_amount ?? 0,
  };
  const out = {
    bags: lot.total_output_bags ?? 0,
    weight: lot.total_output_weight ?? 0,
    amount: lot.total_output_amount ?? 0,
  };
  const status = lotStatus(lot);
  const grades = totalsByGrade(outputs);
  const blockers = completionBlockers(lot);
  const title = `Lot #${lot.lot_no}`;

  const save = async (patch: { outputs?: LotOutput[]; waste_bags?: number }, done: string) => {
    try {
      const saved = await update.mutateAsync({
        id: lot._id,
        data: {
          outputs: outputPayload(patch.outputs ?? outputs),
          waste_bags: patch.waste_bags ?? lot.waste_bags ?? 0,
        },
      });
      setLot(saved);
      toast.success(done);
      return true;
    } catch (error) {
      toastApiError(error, 'Your change could not be saved');
      return false;
    }
  };

  const saveOutput = async (output: LotOutput) => {
    const { index } = editing!;
    const next = index === null ? [...outputs, output] : outputs.map((item, i) => (i === index ? output : item));
    if (await save({ outputs: next }, index === null ? 'Output added' : 'Output saved')) setEditing(null);
  };

  const adjust = () => {
    const balanced = balanceAmounts(outputs, into.amount);
    if (typeof balanced === 'string') return toast.error(balanced);
    void save({ outputs: balanced }, 'Priced the heaviest grade to match the input');
  };

  const markComplete = async () => {
    try {
      await complete.mutateAsync(lot._id);
      toast.success(`${title} is complete`);
      setCompleting(false);
      goBack();
    } catch (error) {
      setCompleting(false);
      toastApiError(error, 'Could not complete the lot');
    }
  };

  const nameOf = (output: LotOutput) => `${lookups.gradeName(output.grade_id)}, ${formatNumber(output.bags)} bags`;
  const pricedGrade = grades.find((grade) => grade.gradeId === pricing);

  return (
    <Screen>
      <Header title={`${title} output`} subtitle={`Pre-Lot #${preLotNoOf(lot) ?? ''}`} onBack={goBack} />
      <Body>
        <Card>
          <Badge {...statusBadge(status, true)} style={{ marginBottom: theme.spacing.md }} />
          <ProgressBar value={status.pct / 100} label={`${Math.round(status.pct)}% of the bags processed`} />
          <View style={{ marginTop: theme.spacing.md }}>
            <DetailRow label="Lot date" value={formatDate(lot.date)} />
            <DetailRow label="Commodity" value={lookups.commodityName(commodityId)} />
            <DetailRow label="Company group" value={lookups.companyGroupName(refId(preLot?.company_group_id))} />
            <DetailRow label="Machine" value={lookups.machineName(refId(lot.machine_id))} />
          </View>
        </Card>

        <Card>
          <Accordion
            title={`Inputs (${lot.inputs.length})`}
            caption={`${formatNumber(into.bags)} bags · ${kg(into.weight)} · ${formatCurrency(into.amount)}`}
          >
            <View style={{ gap: theme.spacing.md }}>
              <SummaryStrip {...into} />
              <InputMemosButton
                inputs={lot.inputs.map((input) => {
                  const id = refId(input.stock_ledger_id);
                  return { stockLedgerId: id, entryNo: stock.find((entry) => entry.id === id)?.entryNo ?? '' };
                })}
              />
              {lot.inputs.map((input, index) => {
                const entry = stock.find((item) => item.id === refId(input.stock_ledger_id));
                const { bags_consumed: bags, consumed_weight: weight } = input;
                return (
                  <View key={input._id ?? index} style={{ gap: 3 }}>
                    <Text variant="bodyStrong">{`#${entry?.entryNo ?? '—'} · ${entry?.grade ?? ''}`}</Text>
                    <Text variant="caption" tone="muted" numeric>
                      {`${formatNumber(bags)} bags · ${kg(weight)} (${kg(bags ? weight / bags : 0)} each)`}
                    </Text>
                    {entry && (
                      <>
                        <Text variant="caption" tone="muted" numeric>
                          {`${formatCurrency(entry.rate)}/kg · ${formatCurrency(entry.rate * weight)}`}
                        </Text>
                        <StockTags id={entry.id} entryNo={entry.entryNo} source={entry.source} lotRef={entry.lotRef} />
                      </>
                    )}
                  </View>
                );
              })}
            </View>
          </Accordion>
        </Card>

        <View style={{ gap: theme.spacing.md }}>
          <SectionHeader
            title={`Outputs (${outputs.length})`}
            caption={readOnly ? undefined : 'Each change is saved right away'}
            action={
              readOnly ? undefined : (
                <Button
                  label="Add output"
                  icon="add"
                  variant="outline"
                  size="sm"
                  onPress={() => setEditing({ index: null })}
                />
              )
            }
          />
          {outputs.length === 0 ? (
            <Card>
              <Text tone="muted">No outputs yet.</Text>
            </Card>
          ) : (
            <SummaryStrip title="Out" {...out} />
          )}
          {outputs.map((output, index) => {
            const weight = weightOf(output);
            const count = memosOf(output.grade_id);
            return (
              <Card key={output._id ?? index}>
                <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text variant="bodyStrong">{lookups.gradeName(output.grade_id)}</Text>
                    <Text variant="caption" tone="muted">
                      {lookups.bagConfigName(output.bag_type_id)}
                    </Text>
                    <Text numeric>{`${formatNumber(output.bags)} bags · ${kg(weight)}`}</Text>
                    <Text variant="caption" tone="muted" numeric>
                      {[
                        `${kg(output.avg_weight_per_bag)} each`,
                        output.total_amount > 0
                          ? `${formatCurrency(output.total_amount / weight)}/kg · ${formatCurrency(output.total_amount)}`
                          : 'Not priced',
                      ].join(' · ')}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {[
                        lookups.locationName(output.location_id),
                        lookups.subLocationName(output.location_id, output.sub_location_id),
                        formatDate(output.date),
                      ].join(' · ')}
                    </Text>
                    {count > 0 && <Badge label={`${count} ${count === 1 ? 'memo' : 'memos'} below`} tone="primary" />}
                  </View>
                  {!readOnly && (
                    <View style={{ flexDirection: 'row' }}>
                      <IconButton
                        icon="create-outline"
                        size={44}
                        accessibilityLabel={`Edit output ${nameOf(output)}`}
                        onPress={() => setEditing({ index })}
                      />
                      <IconButton
                        icon="trash-outline"
                        size={44}
                        tone="danger"
                        accessibilityLabel={`Delete output ${nameOf(output)}`}
                        onPress={() => setDeleting(index)}
                      />
                    </View>
                  )}
                </View>
              </Card>
            );
          })}
          <WasteCard
            key={lot.waste_bags}
            waste={lot.waste_bags ?? 0}
            most={into.bags}
            readOnly={readOnly}
            saving={update.isPending}
            onSave={(waste_bags) => void save({ waste_bags }, 'Waste saved')}
          />
        </View>

        <Card>
          <SectionHeader
            title="Reconciliation"
            caption="What came out against what went in"
            action={
              readOnly ? undefined : (
                <Button
                  label="Adjust"
                  accessibilityLabel="Adjust: price the heaviest grade to match the input amount"
                  icon="color-wand-outline"
                  variant="outline"
                  size="sm"
                  disabled={outputs.length === 0 || into.amount <= 0 || update.isPending}
                  onPress={adjust}
                />
              )
            }
          />
          {grades.map((grade) => {
            const share = into.weight > 0 ? grade.weight / into.weight : 0;
            const name = lookups.gradeName(grade.gradeId);
            return (
              <View key={grade.gradeId} style={{ gap: 4, paddingVertical: theme.spacing.md }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="bodyStrong">{name}</Text>
                    <Text variant="caption" tone="muted" numeric>
                      {`${formatNumber(grade.bags)} bags · ${kg(grade.weight)} · ${formatCurrency(grade.amount)}`}
                    </Text>
                  </View>
                  <Text variant="bodyStrong" numeric>
                    {`${formatCurrency(grade.weight ? grade.amount / grade.weight : 0)}/kg`}
                  </Text>
                  {!readOnly && (
                    <IconButton
                      icon="create-outline"
                      size={44}
                      accessibilityLabel={`Change the rate of ${name}`}
                      onPress={() => setPricing(grade.gradeId)}
                    />
                  )}
                </View>
                <ProgressBar value={share} label={`${(share * 100).toFixed(1)}% of the input weight`} />
              </View>
            );
          })}
          <DetailRow label="Total out" value={`${kg(out.weight)} · ${formatCurrency(out.amount)}`} emphasis />
          <DetailRow
            label="Shortage"
            value={`${kg(into.weight - out.weight)} · ${formatCurrency(into.amount - out.amount)}`}
          />
        </Card>

        <Card>
          <SectionHeader
            title="Output memos"
            caption="A grade's memos show on every batch of it, wherever it is used"
          />
          <ScopeMemos
            scopeType="LOT"
            scopeId={lot._id}
            title={title}
            grades={gradesOfLot(outputs, lookups.gradeName)}
          />
        </Card>
        <LotHistory scope="lots" id={lot._id} kinds={['LOT_OUTPUT', 'LOT_INPUT']} title="Lot history" />

        {!readOnly && outputs.length > 0 && blockers.length > 0 && (
          <Callout tone="warning" title="Not ready to complete" description={`${blockers.join('. ')}.`} />
        )}
      </Body>

      {!readOnly && (
        <ActionBar>
          <Button
            label="Mark complete"
            icon="checkmark-circle-outline"
            style={{ flex: 1 }}
            disabled={blockers.length > 0 || update.isPending}
            onPress={() => setCompleting(true)}
          />
        </ActionBar>
      )}

      {editing && (
        <OutputSheet
          initial={editing.index === null ? undefined : outputs[editing.index]}
          commodityId={commodityId}
          lotDate={istDayOf(lot.date)}
          lookups={lookups}
          saving={update.isPending}
          onSave={(output) => void saveOutput(output)}
          onClose={() => setEditing(null)}
        />
      )}
      {pricedGrade && (
        <RateSheet
          name={lookups.gradeName(pricedGrade.gradeId)}
          weight={pricedGrade.weight}
          rate={pricedGrade.weight ? pricedGrade.amount / pricedGrade.weight : 0}
          saving={update.isPending}
          onClose={() => setPricing(null)}
          onSave={async (rate) => {
            if (await save({ outputs: withGradeRate(outputs, pricedGrade.gradeId, rate) }, 'Rate saved')) {
              setPricing(null);
            }
          }}
        />
      )}
      <ConfirmSheet
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (await save({ outputs: outputs.filter((_, index) => index !== deleting) }, 'Output deleted')) {
            setDeleting(null);
          }
        }}
        loading={update.isPending}
        title="Delete this output?"
        description={deleting !== null && outputs[deleting] ? `${nameOf(outputs[deleting])} will leave the stock.` : ''}
      />
      <ConfirmSheet
        open={completing}
        onClose={() => setCompleting(false)}
        onConfirm={() => void markComplete()}
        loading={complete.isPending}
        tone="primary"
        icon="checkmark-circle-outline"
        title={`Complete ${title}?`}
        description="It cannot be changed afterwards. Unused stock in its pre-lot goes back to the inventory, and its machine is free again."
        confirmLabel="Complete lot"
      />
    </Screen>
  );
}

function WasteCard({
  waste,
  most,
  readOnly,
  saving,
  onSave,
}: {
  waste: number;
  most: number;
  readOnly: boolean;
  saving: boolean;
  onSave: (waste: number) => void;
}) {
  const theme = useTheme();
  const [value, setValue] = useState<number | ''>(waste || '');
  if (readOnly) {
    return (
      <Card>
        <DetailRow label="Waste" value={`${formatNumber(waste)} bags`} />
      </Card>
    );
  }
  const tooMany = Number(value) > most;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: theme.spacing.md }}>
        <Field
          label="Waste bags"
          style={{ flex: 1 }}
          error={tooMany ? `Only ${formatNumber(most)} bags went in` : undefined}
        >
          <NumberInput integer value={value} placeholder="0" onChangeValue={setValue} />
        </Field>
        <Button
          label="Save"
          accessibilityLabel="Save waste bags"
          variant="outline"
          loading={saving}
          disabled={tooMany || (Number(value) || 0) === waste}
          onPress={() => onSave(Number(value) || 0)}
        />
      </View>
    </Card>
  );
}

function RateSheet({
  name,
  weight,
  rate,
  saving,
  onSave,
  onClose,
}: {
  name: string;
  weight: number;
  rate: number;
  saving: boolean;
  onSave: (rate: number) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState<number | ''>(Number(rate.toFixed(2)) || '');
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Rate of ${name}`}
      subtitle="Applies to every batch of this grade"
      footer={
        <Button label="Save rate" fullWidth size="lg" loading={saving} onPress={() => onSave(Number(value) || 0)} />
      }
    >
      <SheetBody>
        <Field label="Rate per kg" hint="In ₹">
          <NumberInput autoFocus value={value} onChangeValue={setValue} />
        </Field>
        <DetailRow label="Amount" value={formatCurrency((Number(value) || 0) * weight)} emphasis />
      </SheetBody>
    </Sheet>
  );
}
