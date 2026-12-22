import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  useBillAssignments,
  useBillEntriesByGrn,
  useDeleteBillEntry,
  useGenerateGrnEntry,
  useInwardEntries,
  useInwardWeighBridgeEntries,
  type BillEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ProgressBar } from '@/components/progress-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, Loading } from '@/components/ui/feedback';
import { Callout, DetailRow } from '@/components/ui/misc';
import { ActionBar, Body, Header, Screen } from '@/components/ui/screen';
import { ConfirmSheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { ScopeMemos } from '@/features/memos/scope-memos';
import { gradesOfGrn } from '@/features/memos/scopes';
import { BillCard } from '@/features/operations/bill-card';
import { GRN_STAGE, grnBilling, inwardBlockedBy, isBillingLocked } from '@/features/operations/inward';
import { useMasterLookups } from '@/features/operations/lookups';
import { useCreateInward } from '@/features/operations/pending-inwards';
import { useDiscardGuard } from '@/hooks/use-discard-guard';
import { useGoBack } from '@/hooks/use-go-back';
import { useModulePermissions, usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatDate, formatNumber, refId } from '@/lib/format';
import { wbiOfGrn } from '@/lib/grn-wbi';
import { useTheme } from '@/theme';

/**
 * The purchase bills of one GRN and how each is shared out over its entries.
 * When every bag is billed and assigned, the last button puts it all in stock.
 */
export default function GrnBillingScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { grnId } = useLocalSearchParams<{ grnId: string }>();
  const goBack = useGoBack('/operations/inward-entry');
  const lookups = useMasterLookups();
  const { can } = usePermissions();
  const { canCreate } = useModulePermissions('billing');

  const grnQuery = useGenerateGrnEntry(grnId);
  const bills = useBillEntriesByGrn(grnId);
  const assignments = useBillAssignments(grnId);
  const inwards = useInwardEntries(null, can('inward-entry:read'));
  const { data: wbis } = useInwardWeighBridgeEntries(null, can('wbi:read'));
  const remove = useDeleteBillEntry();
  const { create, creating, confirmSheet } = useCreateInward();

  const [open, setOpen] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<BillEntry | null>(null);
  const [touched, setTouched] = useState<string[]>([]);
  const { dialog } = useDiscardGuard(touched.length > 0);

  const grn = grnQuery.data;
  const queries = can('inward-entry:read') ? [grnQuery, bills, assignments, inwards] : [grnQuery, bills, assignments];
  if (!grn || queries.some((query) => !query.data)) {
    const failed = queries.find((query) => query.isError);
    return (
      <Screen>
        <Header title="Bills" onBack={goBack} />
        {failed ? (
          <ErrorState message={getErrorMessage(failed.error)} onRetry={() => void failed.refetch()} />
        ) : (
          <Loading label="Loading bills…" />
        )}
      </Screen>
    );
  }

  const rows = assignments.data ?? [];
  const list = bills.data ?? [];
  const billing = grnBilling(grn, list, rows, inwards.data ?? []);
  const locked = isBillingLocked(grn, inwards.data ?? []);
  const blocked = inwardBlockedBy(billing);
  const wbi = wbiOfGrn(wbis, grn);
  const entries = grn.entries ?? [];
  const openForm = (id?: string) =>
    router.push(`/operations/inward-entry/billing/bill?grn=${grn._id}${id ? `&id=${id}` : ''}`);
  const touch = (id: string, changed: boolean) =>
    setTouched((current) => [...current.filter((other) => other !== id), ...(changed ? [id] : [])]);

  const handleDelete = async () => {
    if (!deleting) return;
    try {
      await remove.mutateAsync(deleting._id);
      toast.success(`Bill ${deleting.bill_no} deleted`);
      touch(deleting._id, false);
      setDeleting(null);
    } catch (error) {
      toastApiError(error, 'Could not delete the bill');
    }
  };

  return (
    <Screen>
      <Header
        title={`GRN ${grn.grn_id}`}
        subtitle={[wbi?.vehicle_no || 'No vehicle', formatDate(grn.date)].join(' · ')}
        onBack={goBack}
      />
      <Body>
        <Card style={{ gap: theme.spacing.md }}>
          <Badge {...GRN_STAGE[billing.stage]} />
          <ProgressBar
            value={billing.progress}
            label={`${formatNumber(billing.bags)} of ${formatNumber(grn.total_bags)} bags billed`}
          />
          <View>
            <DetailRow
              label="Bags without a bill"
              value={formatNumber(billing.pending)}
              tone={billing.pending ? 'warning' : 'success'}
            />
            <DetailRow label="Billed weight" value={`${formatNumber(billing.weight)} kg`} />
            <DetailRow label="Billed amount" value={formatCurrency(billing.amount)} emphasis />
          </View>
        </Card>

        {locked && (
          <Callout
            tone="info"
            icon="lock-closed-outline"
            title="In stock, so the bills are locked"
            description="Bill no, bill date, e-way no, agent and remarks can still be corrected."
          />
        )}

        <View style={{ gap: theme.spacing.md }}>
          <SectionHeader
            title={`Bills (${list.length})`}
            caption={
              !list.length
                ? undefined
                : locked
                  ? 'Open a bill to see how it was assigned'
                  : 'Open a bill to assign it to the entries'
            }
            action={
              canCreate && !locked && billing.pending > 0 ? (
                <Button label="Add bill" icon="add" variant="outline" size="sm" onPress={() => openForm()} />
              ) : undefined
            }
          />
          {list.length === 0 && (
            <Card>
              <EmptyState
                icon="receipt-outline"
                title="No bills yet"
                description="Add the bills that came with this truck."
              />
            </Card>
          )}
          {list.map((bill, index) => (
            <BillCard
              key={bill._id}
              index={index}
              bill={bill}
              grn={grn}
              assignments={rows}
              lookups={lookups}
              locked={locked}
              open={open === bill._id}
              onToggle={() => setOpen(open === bill._id ? null : bill._id)}
              onTouched={(changed) => touch(bill._id, changed)}
              onEdit={() => openForm(bill._id)}
              onDelete={() => setDeleting(bill)}
            />
          ))}
        </View>

        <Card>
          <SectionHeader
            title={`GRN entries (${entries.length})`}
            caption="What arrived, and how much of it the bills cover"
          />
          {entries.map((line, index) => {
            const own = rows.filter((row) => row.grn_entry_item_id === line._id);
            const bags = own.reduce((sum, row) => sum + (row.assigned_bags || 0), 0);
            const weight = own.reduce((sum, row) => sum + (row.assigned_weight || 0), 0);
            return (
              <View
                key={line._id}
                style={{
                  flexDirection: 'row',
                  gap: theme.spacing.md,
                  paddingVertical: theme.spacing.md,
                  borderTopWidth: index ? 1 : 0,
                  borderTopColor: theme.colors.border,
                }}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong">
                    {index + 1}. {lookups.commodityName(line.commodity_id)} · {lookups.gradeName(line.grade_id)}
                  </Text>
                  <Text variant="caption" tone="muted">
                    {lookups.bagConfigName(refId(line.bag_type_id))} · {lookups.locationName(line.location_id)} /{' '}
                    {lookups.subLocationName(line.location_id, line.sub_location_id)}
                  </Text>
                  <Text variant="caption" tone={bags ? 'success' : 'muted'} numeric>
                    {bags ? `Assigned: ${formatNumber(bags)} bags, ${formatNumber(weight)} kg` : 'Nothing assigned yet'}
                  </Text>
                </View>
                <Text variant="bodyStrong" numeric>
                  {formatNumber(line.bags_used)} bags
                </Text>
              </View>
            );
          })}
        </Card>

        <Card>
          <SectionHeader title="Memos" caption="They show on this inward's stock wherever it is used next." />
          <ScopeMemos
            scopeType="GRN"
            scopeId={grn._id}
            title={`GRN ${grn.grn_id}`}
            grades={gradesOfGrn(entries, lookups.gradeName)}
          />
        </Card>
      </Body>

      {billing.stage !== 'done' && can('inward-entry:create') && (
        <ActionBar>
          <View style={{ flex: 1, gap: theme.spacing.sm }}>
            {!!blocked && (
              <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>
                {blocked}
              </Text>
            )}
            <Button
              label="Create inward"
              icon="download-outline"
              fullWidth
              disabled={Boolean(blocked) || touched.length > 0}
              loading={creating === grn._id}
              onPress={() => create(grn)}
            />
          </View>
        </ActionBar>
      )}

      <ConfirmSheet
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        onConfirm={() => void handleDelete()}
        loading={remove.isPending}
        title={deleting ? `Delete bill ${deleting.bill_no}?` : ''}
        description="Its assignment to the GRN's entries is removed too."
      />
      {confirmSheet}
      {dialog}
    </Screen>
  );
}
