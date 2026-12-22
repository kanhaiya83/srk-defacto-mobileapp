import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  useBillEntriesByGrn,
  useBillEntry,
  useCreateBillEntry,
  useGenerateGrnEntry,
  useInwardEntries,
  useUpdateBillEntry,
  type BillEntry,
  type GenerateGrnEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Field, Input, NumberInput } from '@/components/ui/field';
import { Accordion, Callout, DetailRow } from '@/components/ui/misc';
import { Select } from '@/components/ui/select';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { MasterSelect } from '@/features/masters/master-select';
import { BILL_EXPENSES } from '@/features/operations/bill-details';
import {
  billPayload,
  billProblem,
  billTotals,
  billValues,
  paperworkOf,
  type BillProblem,
  type BillValues,
} from '@/features/operations/bill-form';
import { isIntraState } from '@/features/operations/bill-maths';
import { bagsLeftToBill, isBillingLocked } from '@/features/operations/inward';
import { billCompany } from '@/features/operations/inward-view';
import { useMasterLookups } from '@/features/operations/lookups';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useFormState } from '@/hooks/use-form-state';
import { useFreshRecord } from '@/hooks/use-fresh-record';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

const BARADANA = [
  { value: 'returnable', label: 'Returnable' },
  { value: 'non-returnable', label: 'Non-returnable' },
];
const FREIGHT = [
  { value: 'paid', label: 'Paid' },
  { value: 'unpaid', label: 'Unpaid' },
];

/** A purchase bill of a GRN, new or existing (`?id=`). */
export default function BillFormRoute() {
  const { grn: grnId, id } = useLocalSearchParams<{ grn: string; id?: string }>();
  const goBack = useGoBack(`/operations/inward-entry/billing/${grnId}`);
  const { can } = usePermissions();
  const readsInwards = can('inward-entry:read');

  const grn = useGenerateGrnEntry(grnId);
  const bills = useBillEntriesByGrn(grnId);
  const inwards = useInwardEntries(null, readsInwards);
  const existing = useBillEntry(id ?? '');
  const bill = useFreshRecord(existing, Boolean(id));

  if (grn.data && bills.data && (inwards.data || !readsInwards) && (bill || !id)) {
    return (
      <BillForm
        grn={grn.data}
        bills={bills.data}
        bill={bill}
        paperworkOnly={Boolean(bill) && isBillingLocked(grn.data, inwards.data ?? [])}
        goBack={goBack}
      />
    );
  }

  const failed = [grn, bills, inwards, existing].find((query) => query.isError);
  return (
    <Screen>
      <Header title="Bill" onBack={goBack} />
      {failed ? (
        <ErrorState message={getErrorMessage(failed.error)} onRetry={() => void failed.refetch()} />
      ) : (
        <Loading label="Loading…" />
      )}
    </Screen>
  );
}

function BillForm({
  grn,
  bills,
  bill,
  paperworkOnly,
  goBack,
}: {
  grn: GenerateGrnEntry;
  bills: BillEntry[];
  bill?: BillEntry;
  /** Its goods are in stock, so only what is written on the paper may change. */
  paperworkOnly: boolean;
  goBack: () => void;
}) {
  const theme = useTheme();
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const create = useCreateBillEntry();
  const update = useUpdateBillEntry();

  /** Counts bills added in one go; each starts from a clean form. */
  const [round, setRound] = useState(0);
  const form = useFormState<BillValues>(`${bill?._id ?? 'new'}-${round}`, () => billValues(bill, grn.entries?.[0]));
  const { values, set, fill } = form;
  const [problem, setProblem] = useState<BillProblem | null>(null);
  const [saving, setSaving] = useState<'close' | 'another' | null>(null);
  const { allowLeave, dialog } = useDiscardGuard(form.dirty);

  const party = lookups.raw.vendors.find((vendor) => vendor._id === values.party_id);
  const totals = billTotals(values, party);
  const { billed, left } = bagsLeftToBill(grn, bills, values.grade_id, bill?._id);
  const number = bill?.bill_number ?? 1 + bills.reduce((max, item) => Math.max(max, item.bill_number || 0), 0);

  const groupsKnown = can('company-group:read');
  const companyOptions = lookups.companyOptions.map((option) =>
    !groupsKnown || lookups.raw.companyGroups.some((group) => group.company_ids?.includes(option.value))
      ? option
      : { ...option, disabled: true, description: 'Add it to a company group first' }
  );
  const sellerOptions = lookups.vendorOptions.filter((option) => {
    const category = lookups.raw.vendors.find((vendor) => vendor._id === option.value)?.category;
    return !category || category.includes('seller') || option.value === bill?.party_id;
  });
  const gradeOptions = lookups.gradeOptions.filter((option) =>
    grn.entries?.some((line) => line.grade_id === option.value)
  );

  const change = (patch: Partial<BillValues>) => {
    set(patch);
    if (problem && problem.key in patch) setProblem(null);
  };
  const errorOf = (key: keyof BillValues) => (problem?.key === key ? problem.message : undefined);
  const amount = (
    key: keyof BillValues & `${string}`,
    label: string,
    more: Partial<React.ComponentProps<typeof NumberInput>> & { hint?: string; required?: boolean } = {}
  ) => {
    const { hint, required, ...input } = more;
    return (
      <Field
        key={key}
        label={label}
        style={{ flex: 1, minWidth: 130 }}
        error={errorOf(key)}
        hint={hint}
        required={required}
      >
        <NumberInput value={values[key]} onChangeValue={(value) => change({ [key]: value })} {...input} />
      </Field>
    );
  };

  const submit = async (then: 'close' | 'another') => {
    // A locked bill keeps its bags; only its paperwork is checked.
    const failure = billProblem(values, paperworkOnly ? Infinity : left);
    setProblem(failure);
    if (failure) return toast.error(failure.message);
    // GST depends on the party's state: without it a saved bill's tax would be wiped.
    if (!paperworkOnly && !party)
      return toast.error("The party's details have not loaded, so its GST is not known. Try again.");
    setSaving(then);
    try {
      if (bill) {
        const data = paperworkOnly
          ? paperworkOf(values)
          : billPayload(values, party, { grn_id: grn._id, bill_number: number });
        await update.mutateAsync({ id: bill._id, data });
        toast.success(`Bill ${values.bill_no} updated`);
      } else {
        const data = billPayload(values, party, { grn_id: grn._id, bill_number: number });
        await create.mutateAsync(data as BillEntry);
        toast.success(`Bill ${values.bill_no} added`, { description: `Net ${formatCurrency(totals.net_amount)}` });
      }
      if (then === 'another') {
        setRound(round + 1);
      } else {
        allowLeave();
        goBack();
      }
    } catch (error) {
      toastApiError(error, 'Could not save the bill');
    } finally {
      setSaving(null);
    }
  };

  const pair = { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.md } as const;

  return (
    <Screen edges={['top']}>
      <Header
        title={bill ? `Edit bill ${bill.bill_no}` : 'Add bill'}
        subtitle={`GRN ${grn.grn_id} · bill entry ${number}`}
      />
      <Body key={round}>
        {paperworkOnly ? (
          <Callout
            tone="info"
            icon="lock-closed-outline"
            title="In stock, so only the paperwork can change"
            description="Company, party, grade, quantities and amounts are locked."
          />
        ) : (
          <Callout
            tone={left > 0 ? 'info' : 'warning'}
            icon="cube-outline"
            title={`${formatNumber(Math.max(0, left))} bags of ${lookups.gradeName(values.grade_id)} left to bill`}
            description={`${formatNumber(billed)} on other bills. The GRN has ${formatNumber(grn.total_bags)} bags in all.`}
          />
        )}

        <Card>
          <SectionHeader title="Bill" />
          <View style={{ gap: theme.spacing.lg }}>
            <View style={pair}>
              <Field label="Bill no" required style={{ flex: 1, minWidth: 130 }} error={errorOf('bill_no')}>
                <Input
                  value={values.bill_no}
                  onChangeText={(bill_no) => change({ bill_no })}
                  autoCapitalize="characters"
                />
              </Field>
              <Field label="Bill date" style={{ flex: 1, minWidth: 130 }}>
                <DateField value={values.bill_date} onChange={(bill_date) => change({ bill_date })} />
              </Field>
            </View>
            <Field label="E-way no" hint="12 digits, if there is one" error={errorOf('eway_no')}>
              <Input
                value={values.eway_no}
                onChangeText={(text) => change({ eway_no: text.replace(/\D/g, '').slice(0, 12) })}
                keyboardType="number-pad"
                inputMode="numeric"
              />
            </Field>
            {!paperworkOnly && (
              <>
                <MasterSelect
                  module="company"
                  label="Company"
                  required
                  value={values.company_id}
                  options={companyOptions}
                  onChange={(company_id) => change({ company_id })}
                  onDefault={bill ? undefined : (company_id) => fill({ company_id })}
                  hint="Who bought the goods"
                  error={errorOf('company_id')}
                />
                <MasterSelect
                  module="vendor"
                  label="Party"
                  required
                  value={values.party_id}
                  options={sellerOptions}
                  onChange={(party_id) => change({ party_id })}
                  onDefault={bill ? undefined : (party_id) => fill({ party_id })}
                  initial={{ category: ['seller'] }}
                  hint={
                    party
                      ? `${party.state || 'No state set'}: ${isIntraState(party.state) ? 'CGST and SGST' : 'IGST'}`
                      : 'Who the goods were bought from'
                  }
                  error={errorOf('party_id')}
                />
              </>
            )}
            <MasterSelect
              module="agent"
              label="Agent"
              value={values.agent_id}
              options={lookups.agentOptions}
              onChange={(agent_id) => change({ agent_id })}
              onDefault={bill ? undefined : (agent_id) => fill({ agent_id })}
              clearable
            />
            {!paperworkOnly && (
              <Field label="Grade" required error={errorOf('grade_id')}>
                <Select
                  value={values.grade_id}
                  options={gradeOptions}
                  title="Grade"
                  onChange={(grade_id) =>
                    change({
                      grade_id,
                      commodity_id:
                        grn.entries?.find((line) => line.grade_id === grade_id)?.commodity_id ?? values.commodity_id,
                    })
                  }
                />
              </Field>
            )}
          </View>
        </Card>

        {paperworkOnly && bill ? (
          <Card>
            <SectionHeader title="Locked figures" />
            <DetailRow label="Company" value={billCompany(bill, lookups)} />
            <DetailRow label="Party" value={lookups.vendorName(bill.party_id)} />
            <DetailRow label="Grade" value={lookups.gradeName(bill.grade_id)} />
            <DetailRow label="Bags" value={formatNumber(bill.total_bags)} />
            <DetailRow label="Weight" value={`${formatNumber(bill.bill_weight)} kg`} />
            <DetailRow label="Net amount" value={formatCurrency(bill.net_amount)} emphasis />
          </Card>
        ) : (
          <>
            <Card>
              <SectionHeader title="Quantity and price" />
              <View style={{ gap: theme.spacing.lg }}>
                <View style={pair}>
                  {amount('total_bags', 'Bags', {
                    integer: true,
                    required: true,
                    hint: `At most ${Math.max(0, left)}`,
                  })}
                  {amount('bill_weight', 'Bill weight', { suffix: 'kg' })}
                </View>
                {amount('amount', 'Amount', { suffix: '₹', hint: 'For the goods, before expenses and GST' })}
                <View>
                  <DetailRow
                    label="Average weight"
                    value={
                      values.bill_weight && values.total_bags
                        ? `${formatNumber(values.bill_weight / values.total_bags)} kg per bag`
                        : null
                    }
                  />
                  <DetailRow label="Average rate" value={totals.rate ? `${formatCurrency(totals.rate)}/kg` : null} />
                </View>
              </View>
            </Card>

            <Card>
              <Accordion
                title="Expenses"
                caption="GST applies to these too"
                defaultOpen={BILL_EXPENSES.some(([key]) => values[key])}
              >
                <View style={{ ...pair, paddingTop: theme.spacing.sm }}>
                  {BILL_EXPENSES.map(([key, label]) => amount(key, label, { suffix: '₹' }))}
                </View>
              </Accordion>
            </Card>

            <Card>
              <Accordion
                title="Adjustments"
                caption="What goes into stock differs from the printed bill"
                defaultOpen={Boolean(values.adjustment_amount || values.adjustment_bags || values.adjustment_weight)}
              >
                <View style={{ gap: theme.spacing.md, paddingTop: theme.spacing.sm }}>
                  <Text variant="caption" tone="muted">
                    Added to the bill&apos;s own figures. Use a minus to take off.
                  </Text>
                  <View style={pair}>
                    {amount('adjustment_bags', 'Bags adjustment', { integer: true, allowNegative: true })}
                    {amount('adjustment_weight', 'Weight adjustment', { allowNegative: true, suffix: 'kg' })}
                  </View>
                  {amount('adjustment_amount', 'Amount adjustment', { allowNegative: true, suffix: '₹' })}
                </View>
              </Accordion>
            </Card>

            <Card>
              <SectionHeader title="Tax and total" />
              <View style={{ gap: theme.spacing.lg }}>
                <View style={pair}>
                  {amount('tax_rate', 'GST rate', { suffix: '%' })}
                  {amount('discount', 'Discount', { suffix: '₹' })}
                </View>
                <View>
                  <DetailRow label="Before GST" value={formatCurrency(totals.amount_before_gst)} />
                  {totals.igst > 0 ? (
                    <DetailRow label="IGST" value={formatCurrency(totals.igst)} />
                  ) : (
                    <>
                      <DetailRow label="CGST" value={formatCurrency(totals.cgst)} />
                      <DetailRow label="SGST" value={formatCurrency(totals.sgst)} />
                    </>
                  )}
                  <DetailRow label="After GST" value={formatCurrency(totals.amount_after_gst)} />
                  <DetailRow label="Net amount" value={formatCurrency(totals.net_amount)} emphasis />
                </View>
              </View>
            </Card>
          </>
        )}

        <Card>
          <SectionHeader title="Other" />
          <View style={{ gap: theme.spacing.lg }}>
            {!paperworkOnly && (
              <View style={pair}>
                <Field label="Baradana" style={{ flex: 1, minWidth: 130 }}>
                  <Select
                    value={values.baradana_type_id}
                    options={BARADANA}
                    onChange={(baradana_type_id) => change({ baradana_type_id })}
                    title="Baradana"
                    clearable
                  />
                </Field>
                <Field label="Freight" style={{ flex: 1, minWidth: 130 }}>
                  <Select
                    value={values.freight_type_id}
                    options={FREIGHT}
                    onChange={(freight_type_id) => change({ freight_type_id })}
                    title="Freight"
                    clearable
                  />
                </Field>
              </View>
            )}
            <Field label="Remarks">
              <Input value={values.remarks} onChangeText={(remarks) => change({ remarks })} />
            </Field>
          </View>
        </Card>

        {!bill && (
          <Button
            label="Save and add another"
            icon="add"
            variant="outline"
            fullWidth
            loading={saving === 'another'}
            disabled={saving !== null}
            onPress={() => void submit('another')}
          />
        )}
      </Body>

      <ActionBar>
        <Button label="Cancel" variant="outline" style={{ flex: 1 }} onPress={goBack} />
        <Button
          label={bill ? 'Save changes' : 'Add bill'}
          style={{ flex: 2 }}
          loading={saving === 'close'}
          disabled={saving !== null}
          onPress={() => void submit('close')}
        />
      </ActionBar>
      {dialog}
    </Screen>
  );
}
