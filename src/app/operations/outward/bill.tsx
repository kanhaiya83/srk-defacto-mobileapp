import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  useCreateOutwardBillEntry,
  useOutward,
  useOutwardBillEntries,
  useUpdateOutwardBillEntry,
  type OutwardBillEntry,
  type OutwardEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { DateField } from '@/components/ui/date-field';
import { EmptyState, ErrorState, Loading } from '@/components/ui/feedback';
import { Field, Input, NumberInput } from '@/components/ui/field';
import { Accordion, Callout, DetailRow } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { toast } from '@/components/ui/toast';
import { MasterSelect } from '@/features/masters/master-select';
import { isIntraState } from '@/features/operations/bill-maths';
import { useMasterLookups } from '@/features/operations/lookups';
import { TaxRows } from '@/features/outward/bills';
import {
  leftToBill,
  OUTWARD_EXPENSES,
  outwardBillPayload,
  outwardBillProblem,
  outwardBillTotals,
  outwardBillValues,
  type OutwardBillProblem,
  type OutwardBillValues,
} from '@/features/outward/outward-bill';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useFormState } from '@/hooks/use-form-state';
import { useFreshRecord } from '@/hooks/use-fresh-record';
import { useGoBack } from '@/hooks/use-go-back';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

/** A sales bill of an outward, new or existing (`?id=`). */
export default function OutwardBillRoute() {
  const { outwardId, id } = useLocalSearchParams<{ outwardId: string; id?: string }>();
  const goBack = useGoBack(`/operations/outward/${outwardId}`);
  const outward = useOutward(outwardId);
  const query = useOutwardBillEntries(outwardId);
  // Also for a new bill: what is left to bill depends on the others.
  const bills = useFreshRecord(query, true);
  const bill = bills?.find((item) => item._id === id);

  if (outward.data && bills && (!id || bill?.is_mutable !== false) && Boolean(bill) === Boolean(id)) {
    return <BillForm key={id ?? 'new'} outward={outward.data} bills={bills} bill={bill} goBack={goBack} />;
  }
  const failed = [outward, query].find((item) => item.isError);
  return (
    <Screen>
      <Header title="Bill" onBack={goBack} />
      {failed ? (
        <ErrorState message={getErrorMessage(failed.error)} onRetry={() => void failed.refetch()} />
      ) : bills && id ? (
        <EmptyState
          icon="lock-closed-outline"
          title={bill ? 'This bill cannot be changed' : 'Bill not found'}
          description={bill ? 'Locked — this bill can no longer be edited' : 'It may have been deleted.'}
        />
      ) : (
        <Loading label="Loading…" />
      )}
    </Screen>
  );
}

function BillForm({
  outward,
  bills,
  bill,
  goBack,
}: {
  outward: OutwardEntry;
  bills: OutwardBillEntry[];
  bill?: OutwardBillEntry;
  goBack: () => void;
}) {
  const theme = useTheme();
  const lookups = useMasterLookups();
  const create = useCreateOutwardBillEntry();
  const update = useUpdateOutwardBillEntry();
  const { values, dirty, set, fill } = useFormState<OutwardBillValues>('form', () =>
    outwardBillValues(outward, bill, bills)
  );
  const [problem, setProblem] = useState<OutwardBillProblem | null>(null);
  const saving = create.isPending || update.isPending;
  const { allowLeave, dialog } = useDiscardGuard(dirty && !saving);

  const party = lookups.raw.vendors.find((vendor) => vendor._id === values.party_id);
  const totals = outwardBillTotals(values, party);
  const left = leftToBill(outward, bills, bill?._id);
  const buyers = lookups.vendorOptions.filter((option) => {
    const category = lookups.raw.vendors.find((vendor) => vendor._id === option.value)?.category;
    return !category || category.includes('buyer') || option.value === values.party_id;
  });

  const change = (patch: Partial<OutwardBillValues>) => {
    set(patch);
    if (problem && problem.key in patch) setProblem(null);
  };
  const errorOf = (key: keyof OutwardBillValues) => (problem?.key === key ? problem.message : undefined);
  const amount = (
    key: (typeof OUTWARD_EXPENSES)[number][0] | 'total_bags' | 'bill_weight' | 'rate' | 'discount' | 'tax_rate',
    label: string,
    {
      hint,
      required,
      ...input
    }: Partial<React.ComponentProps<typeof NumberInput>> & { hint?: string; required?: boolean } = {}
  ) => (
    <Field
      key={key}
      label={label}
      hint={hint}
      required={required}
      error={errorOf(key)}
      style={{ flex: 1, minWidth: 130 }}
    >
      <NumberInput value={values[key]} onChangeValue={(value) => change({ [key]: value })} {...input} />
    </Field>
  );

  const submit = async () => {
    // Bags already on this bill may stay, even where older bills went over.
    const failure = outwardBillProblem(values, Math.max(left.bags, bill?.total_bags ?? 0));
    setProblem(failure);
    if (failure) return toast.error(failure.message);
    // GST depends on the party's state: without it a saved bill's tax would be wiped.
    if (!party) return toast.error("The party's details have not loaded, so its GST is not known. Try again.");
    const data = outwardBillPayload(values, party, outward._id);
    try {
      if (bill) {
        await update.mutateAsync({ id: bill._id, data });
        toast.success(`Bill ${data.bill_no} updated`);
      } else {
        await create.mutateAsync(data);
        toast.success(`Bill ${data.bill_no} added`, { description: `Net ${formatCurrency(totals.net_amount)}` });
      }
      allowLeave();
      goBack();
    } catch (error) {
      toastApiError(error, 'Could not save the bill');
    }
  };

  const pair = { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.md } as const;

  return (
    <Screen edges={['top']}>
      <Header
        title={bill ? `Edit bill ${bill.bill_no}` : 'Add bill'}
        subtitle={`Outward #${outward.outward_no}`}
        onBack={goBack}
      />
      <Body>
        <Callout
          tone={left.bags > 0 ? 'info' : 'warning'}
          icon="cube-outline"
          title={`${formatNumber(left.bags)} bags left to bill`}
          description={`The outward has ${formatNumber(outward.total_bags)} bags, ${formatNumber(left.billed)} on other bills.`}
        />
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
                <DateField value={values.bill_date} onChange={(bill_date) => change({ bill_date })} clearable />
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
            <MasterSelect
              module="company"
              label="Company"
              required
              value={values.company_id}
              options={lookups.companyOptions}
              onChange={(company_id) => change({ company_id })}
              onDefault={bill ? undefined : (company_id) => fill({ company_id })}
              hint="The firm that sells the goods"
              error={errorOf('company_id')}
            />
            <MasterSelect
              module="vendor"
              label="Party"
              required
              value={values.party_id}
              options={buyers}
              onChange={(party_id) => change({ party_id })}
              onDefault={bill ? undefined : (party_id) => fill({ party_id })}
              initial={{ category: ['buyer'] }}
              hint={
                party
                  ? `${party.state || 'No state set'}: ${isIntraState(party.state) ? 'CGST and SGST' : 'IGST'}`
                  : 'Who buys the goods'
              }
              error={errorOf('party_id')}
            />
          </View>
        </Card>

        <Card>
          <SectionHeader title="Quantity and price" />
          <View style={{ gap: theme.spacing.lg }}>
            <View style={pair}>
              {amount('total_bags', 'Bags', { integer: true, hint: `At most ${formatNumber(left.bags)}` })}
              {amount('bill_weight', 'Bill weight', { suffix: 'kg', required: true })}
            </View>
            {amount('rate', 'Rate', { suffix: '₹', hint: 'Per kg' })}
            <DetailRow label="Amount" value={formatCurrency(totals.amount)} emphasis />
          </View>
        </Card>

        <Card>
          <Accordion
            title="Expenses"
            caption="GST applies to these too"
            defaultOpen={OUTWARD_EXPENSES.some(([key]) => values[key])}
          >
            <View style={{ ...pair, paddingTop: theme.spacing.sm }}>
              {OUTWARD_EXPENSES.map(([key, label]) => amount(key, label, { suffix: '₹' }))}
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
              <TaxRows {...totals} />
              <DetailRow label="After GST" value={formatCurrency(totals.amount_after_gst)} />
              <DetailRow label="Net amount" value={formatCurrency(totals.net_amount)} emphasis />
            </View>
          </View>
        </Card>

        <Card>
          <SectionHeader title="Other" />
          <View style={{ gap: theme.spacing.lg }}>
            <Field label="Freight type">
              <Input
                value={values.freight_type_id}
                onChangeText={(freight_type_id) => change({ freight_type_id })}
                placeholder="Optional"
              />
            </Field>
            <Field label="Remarks">
              <Input value={values.remarks} onChangeText={(remarks) => change({ remarks })} placeholder="Optional" />
            </Field>
          </View>
        </Card>
      </Body>
      <ActionBar>
        <Button label="Cancel" variant="outline" style={{ flex: 1 }} disabled={saving} onPress={goBack} />
        <Button
          label={bill ? 'Save changes' : 'Add bill'}
          style={{ flex: 2 }}
          loading={saving}
          onPress={() => void submit()}
        />
      </ActionBar>
      {dialog}
    </Screen>
  );
}
