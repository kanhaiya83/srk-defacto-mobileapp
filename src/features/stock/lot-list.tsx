import { useState } from 'react';
import { View } from 'react-native';

import { useDeleteLot, useLots, type Lot } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { preLotNoOf, statusBadge } from './lot-figures';
import { ActionSheet, ListBody } from '@/components/list-screen';
import { ProgressBar } from '@/components/progress-bar';
import { RecordCard } from '@/components/record-card';
import { ConfirmSheet } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { useListMemos } from '@/features/memos/scope-memos';
import { gradesOfLot } from '@/features/stock/lot-output';
import { useMasterLookups } from '@/features/operations/lookups';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useModulePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { inr, num2, signed } from '@/lib/figures';
import { formatDate, formatNumber, refId } from '@/lib/format';
import { lotStatus } from '@/lib/lot-status';
import { useTheme } from '@/theme';

type Filter = 'all' | 'pending' | 'running' | 'processed' | 'completed';

/** The lots, for the Lot Input and Lot Output screens. */
export function LotList({
  storageKey,
  openLabel,
  onOpen,
  onAdd,
  deletable,
}: {
  storageKey: string;
  /** What opening a lot is called while it is still being worked on. */
  openLabel: string;
  onOpen: (lot: Lot) => void;
  onAdd?: () => void;
  deletable?: boolean;
}) {
  const theme = useTheme();
  const lookups = useMasterLookups();
  const { canUpdate, canDelete } = useModulePermissions('lot');
  const dateFilter = useDateRangeFilter({ storageKey, fields: entryDateFields('Lot date') });
  const list = useLots(dateFilter.query);
  const remove = useDeleteLot();
  const [filter, setFilter] = useState<Filter>('all');
  const [menuFor, setMenuFor] = useState<Lot | null>(null);
  const [deleteFor, setDeleteFor] = useState<Lot | null>(null);

  const lots = list.data ?? [];
  const { memosOf, memoSheet } = useListMemos(
    'LOT',
    lots.map((lot) => lot._id)
  );
  const countOf = (key: Filter) => lots.filter((lot) => lotStatus(lot).key === key).length;
  const commodityOf = (lot: Lot) => lookups.commodityName(refId(lot.commodity_id));
  const machineOf = (lot: Lot) => lookups.machineName(refId(lot.machine_id));

  const handleDelete = async () => {
    if (!deleteFor) return;
    try {
      await remove.mutateAsync(deleteFor._id);
      toast.success(`Lot #${deleteFor.lot_no} deleted`);
      setDeleteFor(null);
    } catch (error) {
      toastApiError(error, 'Could not delete the lot');
    }
  };

  return (
    <>
      <ListBody<Lot, Filter>
        items={filter === 'all' ? lots : lots.filter((lot) => lotStatus(lot).key === filter)}
        isLoading={list.isLoading}
        isError={list.isError}
        errorMessage={list.error ? getErrorMessage(list.error) : undefined}
        onRefresh={() => void list.refetch()}
        refreshing={list.isRefetching}
        keyExtractor={(lot) => lot._id}
        dateFilter={dateFilter}
        noun="lots"
        searchPlaceholder="Search lot, commodity, machine…"
        searchFields={(lot) => [
          `#${lot.lot_no}`,
          `pre-lot #${preLotNoOf(lot)}`,
          commodityOf(lot),
          machineOf(lot),
          formatDate(lot.date),
          lot.remarks,
          lotStatus(lot).label,
        ]}
        filters={[
          { value: 'all', label: 'All', count: lots.length },
          { value: 'pending', label: 'Pending', count: countOf('pending') },
          { value: 'running', label: 'Running', count: countOf('running') },
          { value: 'processed', label: 'Processed', count: countOf('processed') },
          { value: 'completed', label: 'Completed', count: countOf('completed') },
        ]}
        filterValue={filter}
        onFilterChange={setFilter}
        sorts={[
          { key: 'no', label: 'Pre-lot number', kind: 'number', value: preLotNoOf },
          { key: 'date', label: 'Date', kind: 'date', value: (lot) => lot.date },
          { key: 'machine', label: 'Machine', value: machineOf },
          { key: 'pending', label: 'Bags pending', kind: 'number', value: (lot) => lotStatus(lot).pendingBags },
          { key: 'in', label: 'Bags in', kind: 'number', value: (lot) => lot.total_input_bags },
        ]}
        summary={(visible) => ({
          title: 'Put in',
          bags: visible.reduce((sum, lot) => sum + (lot.total_input_bags ?? 0), 0),
          weight: visible.reduce((sum, lot) => sum + (lot.total_input_weight ?? 0), 0),
          amount: visible.reduce((sum, lot) => sum + (lot.total_input_amount ?? 0), 0),
        })}
        emptyTitle="No lots yet"
        emptyDescription="A lot takes bags out of a pre-lot for processing."
        emptyActionLabel={onAdd && 'New lot'}
        onEmptyAction={onAdd}
        renderItem={(lot) => {
          const status = lotStatus(lot);
          const into = { bags: lot.total_input_bags ?? 0, weight: lot.total_input_weight ?? 0 };
          const out = { bags: lot.total_output_bags ?? 0, weight: lot.total_output_weight ?? 0 };
          const recorded = (lot.outputs?.length ?? 0) > 0;
          const balance = lot.prelot_balance;
          const yieldPct = into.weight > 0 ? (out.weight / into.weight) * 100 : 0;
          return (
            <RecordCard
              title={`Lot #${lot.lot_no}`}
              subtitle={[
                formatDate(lot.date),
                commodityOf(lot),
                machineOf(lot),
                preLotNoOf(lot) !== undefined && `Pre-Lot #${preLotNoOf(lot)}`,
              ]
                .filter(Boolean)
                .join(' · ')}
              badges={[statusBadge(status, true)]}
              fields={[
                { label: 'In', value: `${formatNumber(into.bags)} bags, ${formatNumber(into.weight)} kg` },
                { label: 'Out', value: `${formatNumber(out.bags)} bags, ${formatNumber(out.weight)} kg` },
                { label: 'Waste', value: `${formatNumber(lot.waste_bags)} bags` },
                {
                  label: 'Weight difference',
                  // Until outputs are recorded it is just not processed yet, not a loss.
                  value: recorded ? `${signed(out.weight - into.weight, (n) => num2.format(n))} kg` : undefined,
                },
                { label: 'Value in', value: inr.format(lot.total_input_amount ?? 0) },
                {
                  label: 'Value out',
                  value: recorded ? inr.format(lot.total_output_amount ?? 0) : undefined,
                },
              ]}
              footer={
                <View style={{ gap: theme.spacing.sm }}>
                  <ProgressBar
                    value={status.pct / 100}
                    label={[
                      `${Math.round(status.pct)}% processed`,
                      recorded && `${yieldPct.toFixed(1)}% yield by weight`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                  {balance && !lot.is_complete && (
                    <ProgressBar
                      value={balance.allocated_bags ? balance.consumed_bags / balance.allocated_bags : 0}
                      label={`${formatNumber(balance.remaining_bags)} bags left in the pre-lot`}
                    />
                  )}
                </View>
              }
              onPress={() => onOpen(lot)}
              onMenu={deletable ? () => setMenuFor(lot) : undefined}
              memos={memosOf(lot._id, `Lot #${lot.lot_no}`, gradesOfLot(lot.outputs, lookups.gradeName))}
            />
          );
        }}
      />
      <ActionSheet
        open={menuFor !== null}
        onClose={() => setMenuFor(null)}
        title={menuFor ? `Lot #${menuFor.lot_no}` : undefined}
        actions={[
          {
            label: canUpdate && !menuFor?.is_complete ? openLabel : 'View',
            icon: canUpdate && !menuFor?.is_complete ? 'create-outline' : 'eye-outline',
            onPress: () => menuFor && onOpen(menuFor),
          },
          {
            label: 'Delete',
            icon: 'trash-outline',
            tone: 'danger',
            disabled: !canDelete || Boolean(menuFor?.is_complete),
            disabledReason: canDelete ? 'A completed lot cannot be deleted' : 'Your role cannot delete this',
            onPress: () => setDeleteFor(menuFor),
          },
        ]}
      />
      <ConfirmSheet
        open={deleteFor !== null}
        onClose={() => setDeleteFor(null)}
        onConfirm={() => void handleDelete()}
        loading={remove.isPending}
        title={deleteFor ? `Delete Lot #${deleteFor.lot_no}?` : ''}
        description="Its bags go back to the pre-lot, its outputs leave the stock, and its machine is free again."
      />
      {memoSheet}
    </>
  );
}
