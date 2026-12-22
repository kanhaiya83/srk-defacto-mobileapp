import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { entryParts, EntrySheet } from './entry-sheet';
import { stockCsv, stockExcel, stockPrint } from './exports';
import {
  AGE_BUCKETS,
  applyFilters,
  availableValue,
  computeTotals,
  defaultFilters,
  findAnomalies,
  fmtCurrency,
  getEntryAgeDays,
  getStockBreakdown,
  ownerLabel,
  resolveBagLabel,
  resolveLocation,
  resolveName,
  stockSourceLabel,
  summaryCardFilters,
  type AgeBucketFilter,
  type CommodityLevel,
  type FilterState,
  type LookupMaps,
  type SourceFilter,
  type StatusFilter,
  type StockTotals,
} from './helpers';
import { useUnits } from './use-units';
import type { StockLedgerEntry } from '@/api/operations-api';
import { ListBody, type ListSort } from '@/components/list-screen';
import { ShareBar } from '@/components/share-bar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Accordion, Callout, CheckboxRow } from '@/components/ui/misc';
import { MultiSelect, Select, type Option } from '@/components/ui/select';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { ExportButton } from '@/features/export/export-button';
import { MemoBadge } from '@/features/memos/stock-memos';
import type { MasterLookups } from '@/features/operations/lookups';
import type { DateRangeFilter } from '@/hooks/use-date-range-filter';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

const STATES: { status: StatusFilter; label: string; key: string }[] = [
  { status: 'ALL', label: 'Total stock', key: 'total' },
  { status: 'AVAILABLE', label: 'Available', key: 'available' },
  { status: 'PRELOT', label: 'For pre-lots', key: 'prelot' },
  { status: 'PREOUTWARD', label: 'For pre-outwards', key: 'preoutward' },
  { status: 'CONSUMED', label: 'Consumed', key: 'consumed' },
  { status: 'DISPATCHED', label: 'Dispatched', key: 'dispatched' },
  { status: 'TRANSFERRED', label: 'Transferred out', key: 'transferred' },
];

const figureOf = (totals: StockTotals, key: string) => {
  const figures = totals as unknown as Record<string, number>;
  return { bags: figures[`${key}_bags`], weight: figures[`${key}_weight`], value: figures[`${key}_value`] };
};

const SOURCES: { value: SourceFilter; label: string }[] = [
  { value: 'INWARD', label: 'Inward' },
  { value: 'LOT_OUTPUT', label: 'Lot output' },
  { value: 'TRANSFER', label: 'Transfer' },
  { value: 'INITIAL_STOCK', label: 'Initial stock' },
];

const ageTone = (days: number) =>
  days <= 30 ? ('success' as const) : days <= 90 ? ('warning' as const) : ('danger' as const);

export interface StockTabProps {
  entries: StockLedgerEntry[];
  /** The entries that pass the filters. */
  filtered: StockLedgerEntry[];
  filters: FilterState;
  onFilters: (filters: FilterState) => void;
  dateFilter: DateRangeFilter;
  maps: LookupMaps;
  lookups: MasterLookups;
  levels: CommodityLevel[];
  lowStock: Set<string>;
  onSettings: () => void;
  onRefresh: () => void;
  refreshing: boolean;
}

/** The stock ledger: a card for every entry, under figures that also filter it. */
export function StockTab({
  entries,
  filtered,
  filters,
  onFilters,
  dateFilter,
  maps,
  lookups,
  levels,
  lowStock,
  onSettings,
  onRefresh,
  refreshing,
}: StockTabProps) {
  const theme = useTheme();
  const { unit, weight } = useUnits();
  const [selected, setSelected] = useState<StockLedgerEntry | null>(null);

  // What the figures count: everything in scope, whichever figure is picked and used up or not.
  const scope = useMemo(
    () => applyFilters(entries, summaryCardFilters(filters), maps, lowStock, dateFilter.query),
    [entries, filters, maps, lowStock, dateFilter.query]
  );
  const totals = useMemo(() => computeTotals(scope), [scope]);
  const anomalies = useMemo(() => findAnomalies(entries), [entries]);
  const low = levels.filter((level) => lowStock.has(level.commodityId));
  const hidden = filters.status === 'ALL' && !filters.showEmpty ? scope.length - filtered.length : 0;
  const picked = filters.status === 'ALL' ? null : STATES.find((state) => state.status === filters.status);

  const sorts: ListSort<StockLedgerEntry>[] = [
    { key: 'entry', label: 'Entry', value: (e) => e.entry_no },
    { key: 'source', label: 'Source', value: stockSourceLabel },
    {
      key: 'commodity',
      label: 'Commodity',
      value: (e) => resolveName(e.commodity_id, maps.commodity, 'commodity_name'),
    },
    { key: 'grade', label: 'Grade', value: (e) => resolveName(e.grade_id, maps.grade, 'grade_name') },
    { key: 'company', label: 'Company', value: (e) => ownerLabel(e, maps) },
    { key: 'location', label: 'Location', value: (e) => resolveLocation(e.location_id, e.sub_location_id, maps) },
    { key: 'bagType', label: 'Bag type', value: (e) => resolveBagLabel(e.bag_type_id, maps) },
    { key: 'age', label: 'Age', kind: 'number', value: getEntryAgeDays },
    { key: 'bags', label: 'Bags received', kind: 'number', value: (e) => e.original_bags },
    { key: 'weight', label: 'Weight received', kind: 'number', value: (e) => e.original_weight },
    { key: 'left', label: 'Bags available', kind: 'number', value: (e) => getStockBreakdown(e).available_bags },
    {
      key: 'leftWeight',
      label: 'Weight available',
      kind: 'number',
      value: (e) => getStockBreakdown(e).available_weight,
    },
    { key: 'rate', label: 'Rate', kind: 'number', value: (e) => e.rate_per_kg },
    { key: 'value', label: 'Value received', kind: 'number', value: (e) => e.original_amount },
    { key: 'leftValue', label: 'Value available', kind: 'number', value: availableValue },
    {
      key: 'used',
      label: 'Share used',
      kind: 'number',
      value: (e) => 1 - getStockBreakdown(e).available_bags / (e.original_bags || 1),
    },
    { key: 'updated', label: 'Updated', kind: 'date', value: (e) => e.updatedAt },
  ];

  const header = (
    <>
      {low.length > 0 && (
        <Callout
          tone="danger"
          title={`${low.length} ${low.length === 1 ? 'commodity is' : 'commodities are'} at or below the reorder level`}
        >
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, marginTop: theme.spacing.sm }}>
            {low.map((level) => (
              <Button
                key={level.commodityId}
                label={`${level.name}: ${weight(level.availableWeight)} of ${weight(level.reorderLevel)}`}
                accessibilityLabel={`Show ${level.name}, ${weight(level.availableWeight)} of ${weight(level.reorderLevel)}`}
                variant="outline"
                size="sm"
                onPress={() =>
                  onFilters({ ...defaultFilters, commodity: [level.commodityId], showEmpty: filters.showEmpty })
                }
              />
            ))}
            <Button label="Reorder levels" variant="ghost" size="sm" onPress={onSettings} />
          </View>
        </Callout>
      )}
      {anomalies.length > 0 && (
        <Card>
          <Accordion
            title={`${anomalies.length} ${anomalies.length === 1 ? 'entry needs' : 'entries need'} attention`}
            caption="Figures that look wrong and distort the totals"
          >
            {anomalies.slice(0, 30).map(({ entry, issues }) => (
              <Pressable
                key={entry._id}
                accessibilityRole="button"
                onPress={() => setSelected(entry)}
                style={{ minHeight: 44, paddingVertical: theme.spacing.sm, gap: 2 }}
              >
                <Text variant="bodyStrong">
                  {`#${entry.entry_no} · ${resolveName(entry.commodity_id, maps.commodity, 'commodity_name')}`}
                </Text>
                <Text variant="caption" tone="warning">
                  {issues.join(' · ')}
                </Text>
              </Pressable>
            ))}
            {anomalies.length > 30 && (
              <Text variant="caption" tone="muted">{`And ${anomalies.length - 30} more.`}</Text>
            )}
          </Accordion>
        </Card>
      )}
      <StateFigures totals={totals} value={filters.status} onChange={(status) => onFilters({ ...filters, status })} />
    </>
  );

  return (
    <>
      <ListBody<StockLedgerEntry>
        items={filtered}
        onRefresh={onRefresh}
        refreshing={refreshing}
        keyExtractor={(entry) => entry._id}
        header={header}
        query={filters.search}
        onQueryChange={(search) => onFilters({ ...filters, search })}
        searchPlaceholder="Search entry, lot, commodity…"
        sorts={sorts}
        dateFilter={dateFilter}
        noun="entries"
        toolbar={
          <>
            <StockFilterButton
              filters={filters}
              onChange={onFilters}
              entries={entries}
              lookups={lookups}
              found={filtered.length}
            />
            <ExportButton
              what="stock ledger"
              disabled={filtered.length === 0}
              excel={() => stockExcel(filtered, maps)}
              csv={{ name: 'stock-ledger', make: () => stockCsv(filtered, maps) }}
              print={() => stockPrint(filtered, maps, unit)}
            />
          </>
        }
        summary={(visible) => {
          const sum = computeTotals(visible);
          const figure = picked ? figureOf(sum, picked.key) : null;
          const listed = `${visible.length} ${visible.length === 1 ? 'entry' : 'entries'}`;
          return {
            // A picked figure is its own share of these entries, not all they received.
            title: picked ? `${picked.label} in ${listed}` : `Received in ${listed}`,
            bags: figure?.bags ?? sum.total_bags,
            weight: figure?.weight ?? sum.total_weight,
            amount: figure?.value ?? sum.total_value,
            formatWeight: weight,
          };
        }}
        footerNote={
          hidden > 0
            ? `${hidden} used-up ${hidden === 1 ? 'entry is' : 'entries are'} hidden. Turn on “Show used-up stock” in the filters to see ${hidden === 1 ? 'it' : 'them'}.`
            : undefined
        }
        emptyTitle="No stock to show"
        emptyDescription={
          entries.length
            ? `None of the ${entries.length} entries match these filters.`
            : 'Stock appears here once an inward is created or initial stock is entered.'
        }
        emptyActionLabel={entries.length ? 'Clear filters' : undefined}
        onEmptyAction={
          entries.length
            ? () => {
                onFilters(defaultFilters);
                dateFilter.clear();
              }
            : undefined
        }
        renderItem={(entry) => (
          <EntryCard
            entry={entry}
            maps={maps}
            low={lowStock.has(String(entry.commodity_id?._id ?? entry.commodity_id))}
            onPress={() => setSelected(entry)}
          />
        )}
      />
      <EntrySheet entry={selected} maps={maps} onClose={() => setSelected(null)} />
    </>
  );
}

export function EntryCard({
  entry,
  maps,
  low,
  onPress,
}: {
  entry: StockLedgerEntry;
  maps: LookupMaps;
  low?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { weight } = useUnits();
  const parts = getStockBreakdown(entry);
  const age = getEntryAgeDays(entry);
  const line = (value: ReactNode) => (
    <Text variant="caption" tone="muted">
      {value}
    </Text>
  );
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Opens its breakdown, history and memos"
        onPress={onPress}
        style={({ pressed }) => ({ gap: theme.spacing.sm, opacity: pressed ? 0.7 : 1 })}
      >
        <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">{`#${entry.entry_no}`}</Text>
            <Text>
              {`${resolveName(entry.commodity_id, maps.commodity, 'commodity_name')} · ${resolveName(entry.grade_id, maps.grade, 'grade_name')}`}
            </Text>
            {line(`${ownerLabel(entry, maps)} · ${resolveLocation(entry.location_id, entry.sub_location_id, maps)}`)}
            {line(resolveBagLabel(entry.bag_type_id, maps))}
          </View>
          <View style={{ alignItems: 'flex-end', gap: 1 }}>
            <Text variant="heading" numeric>
              {`${formatNumber(parts.available_bags)} bags`}
            </Text>
            <Text variant="caption" tone="muted" numeric>
              {`of ${formatNumber(entry.original_bags)}`}
            </Text>
            <Text variant="caption" numeric>
              {weight(parts.available_weight)}
            </Text>
            <Text variant="caption" tone="muted" numeric>
              {fmtCurrency(availableValue(entry))}
            </Text>
          </View>
        </View>
        <ShareBar parts={entryParts(entry)} height={8} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Badge label={stockSourceLabel(entry)} tone="info" />
          {!!entry.lot_ref && <Badge label={`Old lot ${entry.lot_ref}`} tone="warning" />}
          {age !== null && <Badge label={`${age} ${age === 1 ? 'day' : 'days'}`} tone={ageTone(age)} />}
          {low && <Badge label="Low stock" tone="danger" />}
        </View>
      </Pressable>
      <View style={{ marginTop: 6 }}>
        <MemoBadge stockLedgerId={entry._id} entryNo={entry.entry_no} />
      </View>
    </Card>
  );
}

/** Where all the stock is. Picking a figure lists the entries that hold some of it. */
function StateFigures({
  totals,
  value,
  onChange,
}: {
  totals: StockTotals;
  value: StatusFilter;
  onChange: (status: StatusFilter) => void;
}) {
  const theme = useTheme();
  const { weight } = useUnits();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      role="radiogroup"
      aria-label="Stock by state"
      style={{ marginHorizontal: -theme.spacing.lg }}
      contentContainerStyle={{ gap: theme.spacing.sm, paddingHorizontal: theme.spacing.lg }}
    >
      {STATES.map(({ status, label, key }) => {
        const on = value === status;
        const figure = figureOf(totals, key);
        return (
          <Pressable
            key={status}
            accessibilityRole="radio"
            aria-checked={on}
            onPress={() => onChange(on ? 'ALL' : status)}
            style={({ pressed }) => ({
              minWidth: 138,
              padding: theme.spacing.md,
              gap: 1,
              borderRadius: theme.radius.md,
              borderWidth: on ? 2 : 1,
              margin: on ? 0 : 1,
              borderColor: on ? theme.colors.primary : theme.colors.border,
              backgroundColor: pressed ? theme.colors.surfaceAlt : on ? theme.colors.primarySoft : theme.colors.surface,
            })}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text variant="caption" tone={on ? 'primary' : 'muted'}>
                {label}
              </Text>
              {on && <Ionicons name="checkmark-circle" size={14} color={theme.colors.primary} />}
            </View>
            <Text variant="heading" numeric>
              {`${formatNumber(figure.bags)} bags`}
            </Text>
            <Text variant="caption" numeric>
              {weight(figure.weight)}
            </Text>
            <Text variant="caption" tone="muted" numeric>
              {fmtCurrency(figure.value)}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function StockFilterButton({
  filters,
  onChange,
  entries,
  lookups,
  found,
}: {
  filters: FilterState;
  onChange: (filters: FilterState) => void;
  entries: StockLedgerEntry[];
  lookups: MasterLookups;
  found: number;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const set = (patch: Partial<FilterState>) => onChange({ ...filters, ...patch });

  // Named by the server, as those who see the inventory may not see the vendors.
  const suppliers = useMemo(() => {
    const names = new Map<string, string>();
    for (const entry of entries) {
      entry.supplier_ids?.forEach((id, index) => names.set(id, entry.supplier_names?.[index] ?? 'Unknown supplier'));
    }
    return Array.from(names, ([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [entries]);

  const lists: {
    key: 'commodity' | 'grade' | 'company' | 'supplier' | 'bagType' | 'location';
    label: string;
    options: Option[];
  }[] = [
    { key: 'commodity', label: 'Commodity', options: lookups.commodityOptions },
    { key: 'grade', label: 'Grade', options: lookups.gradeOptions },
    { key: 'company', label: 'Company', options: lookups.companyOptions },
    { key: 'supplier', label: 'Supplier', options: suppliers },
    { key: 'bagType', label: 'Bag type', options: lookups.bagConfigOptions },
    { key: 'location', label: 'Location', options: lookups.locationOptions },
  ];
  const subLocations = filters.location.flatMap((id) => lookups.subLocationOptionsFor(id));
  const count =
    lists.filter(({ key }) => filters[key].length > 0).length +
    [
      filters.source !== 'ALL',
      filters.subLocation.length > 0,
      filters.ageBucket !== 'ALL',
      filters.showEmpty,
      filters.lowStock,
    ].filter(Boolean).length;

  return (
    <>
      <Button
        label={count ? `Filters (${count})` : 'Filters'}
        accessibilityLabel={count ? `Filters, ${count} on` : 'Filters'}
        icon="funnel-outline"
        variant={count ? 'secondary' : 'outline'}
        size="sm"
        style={{ minHeight: 44 }}
        onPress={() => setOpen(true)}
      />
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Filters"
        footer={
          <>
            <Button
              label="Clear all"
              variant="outline"
              style={{ flex: 1 }}
              disabled={!count}
              onPress={() => onChange({ ...defaultFilters, search: filters.search, status: filters.status })}
            />
            <Button label={`Show ${found} ${found === 1 ? 'entry' : 'entries'}`} style={{ flex: 2 }} onPress={() => setOpen(false)} />
          </>
        }
      >
        <SheetBody>
          <Field label="Source">
            <Select
              value={filters.source === 'ALL' ? '' : filters.source}
              options={SOURCES}
              onChange={(source) => set({ source: (source || 'ALL') as SourceFilter })}
              title="Source"
              placeholder="Any"
              clearable
            />
          </Field>
          {lists.map(({ key, label, options }) => (
            <Field
              key={key}
              label={label}
              hint={key === 'supplier' ? 'Only stock from inwards has a supplier' : undefined}
            >
              <MultiSelect
                values={filters[key]}
                options={options}
                onChange={(values) => set({ [key]: values, ...(key === 'location' && { subLocation: [] }) })}
                title={label}
                placeholder="Any"
              />
            </Field>
          ))}
          {subLocations.length > 0 && (
            <Field label="Sub-location">
              <MultiSelect
                values={filters.subLocation}
                options={subLocations}
                onChange={(subLocation) => set({ subLocation })}
                title="Sub-location"
                placeholder="Any"
              />
            </Field>
          )}
          <Field label="Age">
            <Select
              value={filters.ageBucket === 'ALL' ? '' : filters.ageBucket}
              options={AGE_BUCKETS.map(({ key, label }) => ({ value: key, label }))}
              onChange={(bucket) => set({ ageBucket: (bucket || 'ALL') as AgeBucketFilter })}
              title="Age"
              placeholder="Any"
              clearable
            />
          </Field>
          <View style={{ gap: theme.spacing.sm }}>
            <CheckboxRow
              label="Show used-up stock"
              checked={filters.showEmpty}
              onChange={(showEmpty) => set({ showEmpty })}
            />
            <CheckboxRow
              label="Only commodities that are low"
              checked={filters.lowStock}
              onChange={(lowStock) => set({ lowStock })}
            />
          </View>
        </SheetBody>
      </Sheet>
    </>
  );
}
