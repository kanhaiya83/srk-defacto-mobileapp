import { useState } from 'react';
import { View } from 'react-native';

import {
  useBagStockManualEntries,
  useBagStockSummary,
  useCreateBagStockManualEntry,
  type BagStockLedgerEntry,
  type BagStockManualEntry,
} from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { Fab, ListBody } from '@/components/list-screen';
import { RecordCard } from '@/components/record-card';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Field, Input, NumberInput } from '@/components/ui/field';
import { Segmented } from '@/components/ui/misc';
import { Header, Screen } from '@/components/ui/screen';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { toast } from '@/components/ui/toast';
import { MasterSelect } from '@/features/masters/master-select';
import { useMasterLookups, type MasterLookups } from '@/features/operations/lookups';
import { entryDateFields, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { useFieldFilters } from '@/hooks/use-field-filters';
import { useModulePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { signed } from '@/lib/figures';
import { formatDate, formatDateTime, formatNumber, refId, today } from '@/lib/format';
import { useTheme } from '@/theme';

type Row = BagStockLedgerEntry | BagStockManualEntry;
type Status = 'EMPTY' | 'FILLED';

const STATUS: { value: Status; label: string }[] = [
  { value: 'EMPTY', label: 'Empty bags' },
  { value: 'FILLED', label: 'Filled bags' },
];

const bags = (count: number) => formatNumber(count);

/** How many bags of each kind are filled and how many empty, and the corrections made by hand. */
export default function BagStockScreen() {
  const theme = useTheme();
  const lookups = useMasterLookups();
  const { canCreate } = useModulePermissions('bag-stock');
  const [tab, setTab] = useState<'overview' | 'adjustments'>('overview');
  const [adding, setAdding] = useState(false);
  const summary = useBagStockSummary();
  // Only the corrections have a date; the overview is a running balance.
  const dateFilter = useDateRangeFilter({ storageKey: 'bag-stock-manual', fields: entryDateFields('Entry date') });
  const manual = useBagStockManualEntries(dateFilter.query);

  const configOf = (row: Row) => row.bag_type_config_id;
  const nameOf = (row: Row) => lookups.bagConfigName(refId(configOf(row)));
  const sizes = [...new Set([...(summary.data ?? []), ...(manual.data ?? [])].map((row) => configOf(row)?.bag_size_kg))]
    .filter(Boolean)
    .sort((a, b) => a - b);

  // The same filters for both lists, and kept when changing between them.
  const filters = useFieldFilters<Row>([
    {
      key: 'type',
      label: 'Bag type',
      options: lookups.bagTypeOptions,
      of: (row) => [refId(configOf(row)?.bag_type_id)],
    },
    {
      key: 'grade',
      label: 'Bag grade',
      options: lookups.bagGradeOptions,
      of: (row) => [refId(configOf(row)?.bag_grade_id)],
    },
    {
      key: 'size',
      label: 'Bag size',
      options: sizes.map((size) => ({ value: String(size), label: `${size} kg` })),
      of: (row) => [String(configOf(row)?.bag_size_kg)],
    },
    {
      key: 'status',
      label: 'Filled or empty',
      options: STATUS,
      of: (row) =>
        'status' in row ? [row.status] : [row.filled_bags > 0 ? 'FILLED' : null, row.empty_bags > 0 ? 'EMPTY' : null],
    },
  ]);

  const kinds = filters.apply(summary.data ?? []) as BagStockLedgerEntry[];
  const entries = filters.apply(manual.data ?? []) as BagStockManualEntry[];

  return (
    <Screen>
      <Header title="Bag Stock" subtitle="Filled and empty bags" />
      <View style={{ paddingHorizontal: theme.spacing.lg }}>
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'overview', label: 'Stock' },
            { value: 'adjustments', label: 'Adjustments' },
          ]}
        />
      </View>
      {tab === 'overview' ? (
        <ListBody<BagStockLedgerEntry>
          key="overview"
          items={kinds}
          isLoading={summary.isLoading}
          isError={summary.isError}
          errorMessage={summary.error ? getErrorMessage(summary.error) : undefined}
          onRefresh={() => void summary.refetch()}
          refreshing={summary.isRefetching}
          keyExtractor={(row) => row._id}
          searchPlaceholder="Search bags…"
          searchFields={(row) => [nameOf(row)]}
          fieldFilters={filters}
          noun="bags"
          sorts={[
            { key: 'name', label: 'Bag', value: nameOf },
            { key: 'filled', label: 'Filled bags', kind: 'number', value: (row) => row.filled_bags },
            { key: 'empty', label: 'Empty bags', kind: 'number', value: (row) => row.empty_bags },
            { key: 'all', label: 'All bags', kind: 'number', value: (row) => row.filled_bags + row.empty_bags },
          ]}
          summary={(visible) => {
            const filled = visible.reduce((sum, row) => sum + (row.filled_bags || 0), 0);
            const empty = visible.reduce((sum, row) => sum + (row.empty_bags || 0), 0);
            return {
              title: 'Bags',
              more: [
                { label: 'Filled', value: bags(filled) },
                { label: 'Empty', value: bags(empty) },
                { label: 'All', value: bags(filled + empty) },
              ],
            };
          }}
          emptyTitle="No bags yet"
          emptyDescription="Bags are counted as goods come in and go out."
          renderItem={(row) => (
            <RecordCard
              title={nameOf(row)}
              fields={[
                { label: 'Filled', value: bags(row.filled_bags) },
                { label: 'Empty', value: bags(row.empty_bags) },
                { label: 'All bags', value: bags(row.filled_bags + row.empty_bags), emphasis: true },
              ]}
            />
          )}
        />
      ) : (
        <ListBody<BagStockManualEntry>
          key="adjustments"
          items={entries}
          isLoading={manual.isLoading}
          isError={manual.isError}
          errorMessage={manual.error ? getErrorMessage(manual.error) : undefined}
          onRefresh={() => void manual.refetch()}
          refreshing={manual.isRefetching}
          keyExtractor={(row) => row._id}
          dateFilter={dateFilter}
          fieldFilters={filters}
          noun="adjustments"
          searchPlaceholder="Search bags, remarks…"
          searchFields={(row) => [nameOf(row), row.remarks]}
          sorts={[
            { key: 'date', label: 'Date', kind: 'date', value: (row) => row.date },
            { key: 'name', label: 'Bag', value: nameOf },
            { key: 'qty', label: 'Bags', kind: 'number', value: (row) => row.qty },
            { key: 'status', label: 'Filled or empty', value: (row) => row.status },
            { key: 'updated', label: 'Updated', kind: 'date', value: (row) => row.updatedAt },
          ]}
          summary={(visible) => {
            const sum = (rows: BagStockManualEntry[]) => rows.reduce((total, row) => total + (row.qty || 0), 0);
            return {
              title: 'Adjusted',
              more: [
                { label: 'Added', value: bags(sum(visible.filter((row) => row.qty > 0))) },
                { label: 'Taken away', value: bags(-sum(visible.filter((row) => row.qty < 0))) },
                { label: 'Altogether', value: signed(sum(visible), bags) },
              ],
            };
          }}
          emptyTitle="No adjustments yet"
          emptyDescription="Add one when a count of the bags differs from what is here."
          emptyActionLabel={canCreate ? 'Add adjustment' : undefined}
          onEmptyAction={() => setAdding(true)}
          renderItem={(row) => (
            <RecordCard
              title={`${signed(row.qty, bags)} · ${nameOf(row)}`}
              subtitle={formatDate(row.date)}
              badge={
                row.status === 'FILLED' ? { label: 'Filled', tone: 'success' } : { label: 'Empty', tone: 'neutral' }
              }
              fields={[
                { label: 'Remarks', value: row.remarks },
                { label: 'Entered', value: formatDateTime(row.createdAt) },
              ]}
            />
          )}
        />
      )}
      {canCreate && <Fab label="Adjust" icon="create-outline" onPress={() => setAdding(true)} />}
      {adding && <AdjustmentSheet lookups={lookups} onClose={() => setAdding(false)} />}
    </Screen>
  );
}

/** A correction. A phone's number pad has no minus key, so its direction is a choice. */
function AdjustmentSheet({ lookups, onClose }: { lookups: MasterLookups; onClose: () => void }) {
  const create = useCreateBagStockManualEntry();
  const [form, setForm] = useState({
    bag: '',
    direction: 'add' as 'add' | 'remove',
    count: '' as number | '',
    status: 'EMPTY' as Status,
    date: today(),
    remarks: '',
  });
  const [checked, setChecked] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm((current) => ({ ...current, ...patch }));
  const errors = checked
    ? {
        bag: form.bag ? undefined : 'Select the bags',
        count: form.count ? undefined : 'Enter how many bags',
      }
    : {};

  const save = async () => {
    setChecked(true);
    if (!form.bag || !form.count) return;
    try {
      await create.mutateAsync({
        bag_type_config_id: form.bag,
        qty: form.direction === 'add' ? form.count : -form.count,
        status: form.status,
        date: form.date,
        remarks: form.remarks,
      });
      toast.success('Bag stock adjusted');
      onClose();
    } catch (error) {
      toastApiError(error, 'Could not save the adjustment');
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Adjust bag stock"
      footer={
        <>
          <Button label="Cancel" variant="outline" style={{ flex: 1 }} onPress={onClose} />
          <Button label="Save" style={{ flex: 2 }} loading={create.isPending} onPress={() => void save()} />
        </>
      }
    >
      <SheetBody>
        <MasterSelect
          module="bag-type-config"
          label="Bags"
          required
          value={form.bag}
          options={lookups.bagConfigOptions}
          onChange={(bag) => set({ bag })}
          onDefault={(bag) => set({ bag })}
          error={errors.bag}
        />
        <Segmented value={form.status} options={STATUS} onChange={(status) => set({ status })} />
        <Segmented
          value={form.direction}
          options={[
            { value: 'add', label: 'Add bags' },
            { value: 'remove', label: 'Take bags away' },
          ]}
          onChange={(direction) => set({ direction })}
        />
        <Field label="Number of bags" required error={errors.count}>
          <NumberInput integer value={form.count} onChangeValue={(count) => set({ count })} />
        </Field>
        <Field label="Date" required>
          <DateField value={form.date} onChange={(date) => date && set({ date })} />
        </Field>
        <Field label="Remarks">
          <Input value={form.remarks} onChangeText={(remarks) => set({ remarks })} multiline placeholder="Optional" />
        </Field>
      </SheetBody>
    </Sheet>
  );
}
