import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { useTransferChallan, useUpdateTransferChallan, type TransferChallan } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { SummaryStrip } from '@/components/summary-strip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/field';
import { Callout, DetailRow } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { ExportButton } from '@/features/export/export-button';
import { useMasterLookups } from '@/features/operations/lookups';
import {
  challanDetailsError,
  challanDetailsFrom,
  toChallanHeader,
  type ChallanDetailsKey,
} from '@/features/stock/challan-details';
import { ChallanFields } from '@/features/stock/challan-fields';
import {
  challanNo,
  commodityOf,
  destinationOf,
  differenceTone,
  entryNoOf,
  gradeOf,
  placeOf,
  sourcesOf,
  transferNo,
} from '@/features/stock/transfer';
import { challanDocument, challanExcel, weighBridgeRows } from '@/features/stock/transfer-challan';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useFormState } from '@/hooks/use-form-state';
import { useGoBack } from '@/hooks/use-go-back';
import { usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

/** One truck's inter-transfer slip. */
export default function TransferChallanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const goBack = useGoBack('/operations/transfer-challan-report');
  const { data: challan, error, refetch } = useTransferChallan(id);
  const [editing, setEditing] = useState(false);

  if (!challan) {
    return (
      <Screen>
        <Header title="Transfer challan" onBack={goBack} />
        {error ? (
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        ) : (
          <Loading label="Loading challan…" />
        )}
      </Screen>
    );
  }
  return editing ? (
    <EditDetails challan={challan} onDone={() => setEditing(false)} />
  ) : (
    <Slip challan={challan} goBack={goBack} onEdit={() => setEditing(true)} />
  );
}

function Slip({ challan, goBack, onEdit }: { challan: TransferChallan; goBack: () => void; onEdit: () => void }) {
  const theme = useTheme();
  const { can } = usePermissions();
  const { totals, transfers } = challan;
  const cancelled = transfers.some((row) => row.status === 'CANCELLED');

  return (
    <Screen>
      <Header
        title={challanNo(challan)}
        subtitle={['Inter-transfer', formatDate(challan.date)].join(' · ')}
        onBack={goBack}
      />
      <Body>
        <Card>
          <Badge
            style={{ marginBottom: theme.spacing.sm }}
            {...(challan.status === 'ACTIVE'
              ? { label: 'Active', tone: 'success' as const }
              : { label: 'All transfers cancelled', tone: 'danger' as const })}
          />
          <DetailRow label="Book no" value={challan.book_no} />
          <DetailRow label="From" value={sourcesOf(challan)} emphasis />
          <DetailRow label="To" value={destinationOf(challan)} emphasis />
          <DetailRow label="Truck no" value={challan.vehicle_no} />
          <DetailRow label="Driver" value={challan.driver_name} />
          <DetailRow label="Mobile no" value={challan.mobile_no} />
          <DetailRow label="E-way no" value={challan.eway_no} />
          <DetailRow label="Transportation" value={challan.transporter} />
          <DetailRow label="Bilty no" value={challan.bilty_no} />
          {!!challan.remarks && <DetailRow label="Remarks" value={challan.remarks} />}
        </Card>

        <View style={{ alignItems: 'flex-start' }}>
          <ExportButton what="challan" excel={() => challanExcel(challan)} print={() => challanDocument(challan)} />
        </View>

        <SummaryStrip
          title={cancelled ? 'Total, without cancelled' : 'Total'}
          bags={totals.bags}
          weight={totals.sheet_weight}
          amount={totals.amount}
        />

        <View style={{ gap: theme.spacing.md }}>
          <SectionHeader title={`Stock (${transfers.length})`} />
          {transfers.map((row) => (
            <Card key={row._id}>
              <View style={{ flexDirection: 'row', gap: theme.spacing.md, marginBottom: theme.spacing.sm }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong">{`${transferNo(row)} · ${commodityOf(row)} ${gradeOf(row)}`}</Text>
                  <Text variant="caption" tone="muted">
                    {placeOf(row.from_location_id, row.from_sub_location_id)}
                  </Text>
                </View>
                {row.status === 'CANCELLED' && <Badge label="Cancelled" tone="danger" />}
              </View>
              <DetailRow label="Source entry" value={`#${entryNoOf(row.from_stock_ledger_id)}`} />
              {row.status === 'ACTIVE' && (
                <DetailRow label="New entry" value={`#${entryNoOf(row.to_stock_ledger_id)}`} />
              )}
              <DetailRow
                label="Moved"
                value={`${formatNumber(row.bags)} bags, ${formatNumber(row.weight)} kg`}
                emphasis={row.status === 'ACTIVE'}
              />
              <DetailRow
                label="Average"
                value={`${formatNumber(row.avg_weight)} kg per bag, ${formatCurrency(row.avg_rate)}/kg`}
              />
            </Card>
          ))}
        </View>

        <Card>
          <SectionHeader title="Weigh bridge" />
          {weighBridgeRows(challan).map(({ label, value }) => (
            <DetailRow
              key={label}
              label={label}
              value={value}
              {...(label === 'Difference' && { tone: differenceTone(totals.difference), emphasis: true })}
            />
          ))}
        </Card>
      </Body>
      {can('stock-transfer:update') && (
        <ActionBar>
          <Button label="Edit details" icon="create-outline" style={{ flex: 1 }} onPress={onEdit} />
        </ActionBar>
      )}
    </Screen>
  );
}

function EditDetails({ challan, onDone }: { challan: TransferChallan; onDone: () => void }) {
  const lookups = useMasterLookups();
  const update = useUpdateTransferChallan();
  const [problem, setProblem] = useState<[ChallanDetailsKey, string] | null>(null);
  const { values, dirty, set } = useFormState(challan._id, () => ({
    ...challanDetailsFrom(challan),
    remarks: challan.remarks ?? '',
  }));
  const { guard, allowLeave, dialog } = useDiscardGuard(dirty && !update.isPending);

  const save = async () => {
    const { remarks, ...details } = values;
    const failure = challanDetailsError(details);
    setProblem(failure);
    if (failure) return toast.error(failure[1]);
    try {
      await update.mutateAsync({ id: challan._id, data: { ...toChallanHeader(details), remarks } });
      toast.success(`${challanNo(challan)} updated`);
      allowLeave();
      onDone();
    } catch (error) {
      toastApiError(error, 'Could not update the challan');
    }
  };

  return (
    <Screen>
      <Header title={`Edit ${challanNo(challan)}`} subtitle="Vehicle and weigh bridge" onBack={() => guard(onDone)} />
      <Body>
        <Callout
          title="The stock does not change here"
          description="To change the bags or weight of a transfer, cancel it and transfer the stock again."
        />
        <ChallanFields
          values={values}
          onChange={(patch) => {
            setProblem(null);
            set(patch);
          }}
          lookups={lookups}
          sheetWeight={challan.totals.sheet_weight}
          bagWeight={challan.totals.auto_less_bardana}
          problem={problem}
        />
        <Card>
          <Field label="Remarks">
            <Input
              value={values.remarks}
              onChangeText={(remarks) => set({ remarks })}
              multiline
              placeholder="Optional"
            />
          </Field>
        </Card>
      </Body>
      <ActionBar>
        <Button
          label="Cancel"
          variant="outline"
          style={{ flex: 1 }}
          disabled={update.isPending}
          onPress={() => guard(onDone)}
        />
        <Button label="Save" style={{ flex: 2 }} loading={update.isPending} onPress={() => void save()} />
      </ActionBar>
      {dialog}
    </Screen>
  );
}
