import { useState } from 'react';
import { View } from 'react-native';

import { BillDetails } from './bill-details';
import {
  bagsFree,
  billState,
  billTarget,
  checkRows,
  isUnsaved,
  linesForBill,
  replaceAssignments,
  startingRows,
  withAllOn,
  withBags,
  withWeight,
  type AssignRow,
} from './inward';
import { billCompany } from './inward-view';
import type { MasterLookups } from './lookups';
import {
  useSaveBillAssignments,
  type BillAssignment,
  type BillEntry,
  type GenerateGrnEntry,
} from '@/api/operations-api';
import { LineCard } from '@/components/line-card';
import { Button } from '@/components/ui/button';
import { Field, NumberInput } from '@/components/ui/field';
import { Callout, DetailRow } from '@/components/ui/misc';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { useModulePermissions } from '@/hooks/use-permissions';
import { useSyncedState } from '@/hooks/use-synced-state';
import { toastApiError } from '@/lib/api-error';
import { formatCurrency, formatNumber, refId } from '@/lib/format';
import { useTheme } from '@/theme';

const STATE = {
  assigned: { label: 'Assigned', tone: 'success' },
  partial: { label: 'Partly assigned', tone: 'warning' },
  unassigned: { label: 'Not assigned', tone: 'danger' },
} as const;

const kg = (value: number) => `${formatNumber(value)} kg`;

/**
 * One bill of a GRN. Opened, it shares the bill's bags and weight out over the
 * GRN's entries of the same grade; that sharing is what stock is made from.
 */
export function BillCard({
  bill,
  index,
  grn,
  assignments,
  lookups,
  locked,
  open,
  onToggle,
  onTouched,
  onEdit,
  onDelete,
}: {
  bill: BillEntry;
  index: number;
  grn: GenerateGrnEntry;
  /** Every saved assignment of the GRN. */
  assignments: BillAssignment[];
  lookups: MasterLookups;
  /** Stock exists for this GRN: nothing can be reassigned or deleted. */
  locked: boolean;
  open: boolean;
  onToggle: () => void;
  /** Reports whether the user has changes here that are not saved. */
  onTouched: (touched: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const theme = useTheme();
  const save = useSaveBillAssignments();
  const { canCreate, canUpdate, canDelete } = useModulePermissions('billing');
  const [reading, setReading] = useState(false);

  const entries = grn.entries ?? [];
  const lines = linesForBill(bill, entries);
  const target = billTarget(bill);
  const own = assignments.filter((row) => row.bill_entry_id === bill._id);
  // Starts again whenever what is saved, or what must be shared out, changes.
  const key = JSON.stringify([target, own.map((row) => [row._id, row.assigned_bags, row.assigned_weight])]);
  const [rows, setRows] = useSyncedState<AssignRow[]>(key, () => startingRows(bill, entries, assignments));

  const state = billState(bill, assignments);
  const check = checkRows(bill, rows, entries, assignments);
  const unsaved = isUnsaved(bill._id, rows, assignments);
  // Saving needs "create": assignments are replaced as a set.
  const editable = !locked && canCreate;
  const adjusted = target.bags !== bill.total_bags || target.weight !== (bill.bill_weight || 0);

  const change = (next: AssignRow[]) => {
    setRows(next);
    onTouched(true);
  };

  const submit = async () => {
    try {
      await save.mutateAsync({ grn_id: grn._id, assignments: replaceAssignments(assignments, bill._id, rows) });
      onTouched(false);
      toast.success(`Bill ${bill.bill_no} assigned`);
    } catch (error) {
      toastApiError(error, 'Could not save the assignment');
    }
  };

  return (
    <LineCard
      index={index}
      name="bill"
      title={`Bill ${bill.bill_no}`}
      subtitle={`${lookups.vendorName(bill.party_id)} · ${lookups.gradeName(bill.grade_id)}`}
      badge={STATE[state]}
      value={`${formatNumber(bill.total_bags)} bags`}
      open={open}
      onToggle={onToggle}
    >
      <View>
        <DetailRow label="Company" value={billCompany(bill, lookups)} />
        <DetailRow label="Weight" value={kg(bill.bill_weight || 0)} />
        <DetailRow label="Amount" value={`${formatCurrency(bill.amount)} at ${formatCurrency(bill.rate)}/kg`} />
        {adjusted && (
          <DetailRow label="After adjustment" value={`${formatNumber(target.bags)} bags, ${kg(target.weight)}`} />
        )}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
        <Button
          label="Full bill"
          accessibilityLabel={`Full details of bill ${bill.bill_no}`}
          icon="eye-outline"
          variant="outline"
          size="sm"
          onPress={() => setReading(true)}
        />
        {canUpdate && (
          <Button
            label="Edit"
            accessibilityLabel={`Edit bill ${bill.bill_no}`}
            icon="create-outline"
            variant="outline"
            size="sm"
            onPress={onEdit}
          />
        )}
        {canDelete && !locked && (
          <Button
            label="Delete"
            accessibilityLabel={`Delete bill ${bill.bill_no}`}
            icon="trash-outline"
            variant="outline"
            size="sm"
            onPress={onDelete}
          />
        )}
      </View>

      <View style={{ gap: 2 }}>
        <Text variant="heading" accessibilityRole="header">
          Assign to GRN entries
        </Text>
        <Text variant="caption" accessibilityLiveRegion="polite">
          <Text variant="caption" tone={check.bagsMatch ? 'success' : 'danger'} numeric>
            {formatNumber(check.bags)} of {formatNumber(target.bags)} bags
          </Text>
          {' · '}
          <Text variant="caption" tone={check.weightMatch ? 'success' : 'danger'} numeric>
            {formatNumber(check.weight)} of {kg(target.weight)}
          </Text>
        </Text>
      </View>

      {lines.length === 0 && (
        <Callout
          tone="warning"
          title="No entry of this grade"
          description="The GRN has no entry of this bill's grade to assign it to."
        />
      )}

      {lines.map((line) => {
        const row = rows.find((item) => item.grn_entry_item_id === line._id);
        const free = bagsFree(line, bill._id, assignments);
        const place = `${lookups.locationName(line.location_id)} / ${lookups.subLocationName(line.location_id, line.sub_location_id)}`;
        const at = `entry ${entries.indexOf(line) + 1}`;
        return (
          <View
            key={line._id}
            role="group"
            aria-label={`Entry ${entries.indexOf(line) + 1}, ${place}`}
            style={{
              gap: theme.spacing.md,
              padding: theme.spacing.md,
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.surfaceAlt,
            }}
          >
            <View style={{ gap: 2 }}>
              <Text variant="bodyStrong">{`Entry ${entries.indexOf(line) + 1} · ${place}`}</Text>
              <Text variant="caption" tone="muted">
                {lookups.bagConfigName(refId(line.bag_type_id))} · {formatNumber(line.bags_used)} bags
              </Text>
              <Text variant="caption" tone={free === 0 ? 'danger' : 'success'}>
                {formatNumber(free)} bags free for this bill
              </Text>
            </View>
            <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
              <Field label="Bags" style={{ flex: 1 }} error={check.problems[line._id]}>
                <NumberInput
                  integer
                  accessibilityLabel={`Bags for ${at}`}
                  value={row?.assigned_bags}
                  editable={editable}
                  onChangeValue={(value) => change(withBags(rows, line._id, value, bill))}
                />
              </Field>
              <Field label="Weight" style={{ flex: 1 }}>
                <NumberInput
                  suffix="kg"
                  accessibilityLabel={`Weight for ${at}`}
                  value={row?.assigned_weight}
                  editable={editable}
                  onChangeValue={(value) => change(withWeight(rows, line._id, value))}
                />
              </Field>
            </View>
            {editable && lines.length > 1 && free >= target.bags && row?.assigned_bags !== target.bags && (
              <Button
                label="Put the whole bill here"
                accessibilityLabel={`Put the whole bill on ${at}`}
                icon="flash-outline"
                variant="outline"
                size="sm"
                onPress={() => change(withAllOn(rows, line._id, bill))}
              />
            )}
          </View>
        );
      })}

      {editable && lines.length > 0 && (
        <>
          {unsaved && (
            <Callout
              tone="warning"
              title="Not saved yet"
              description={
                check.valid
                  ? 'This bill stays unassigned until you save.'
                  : 'Share out all its bags and weight, then save.'
              }
            />
          )}
          <Button
            label={state === 'assigned' ? 'Update assignment' : 'Save assignment'}
            fullWidth
            disabled={!check.valid || !unsaved}
            loading={save.isPending}
            onPress={() => void submit()}
          />
        </>
      )}

      <Sheet
        open={reading}
        onClose={() => setReading(false)}
        title={`Bill ${bill.bill_no}`}
        subtitle={lookups.vendorName(bill.party_id)}
      >
        <SheetBody>
          <BillDetails bill={bill} lookups={lookups} />
        </SheetBody>
      </Sheet>
    </LineCard>
  );
}
