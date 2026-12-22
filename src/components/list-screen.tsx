import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { DateRangeFilter } from './filters/date-range-filter';
import { FieldFilterButton, type FieldFilterState } from './filters/field-filters';
import { SummaryStrip, type SummaryStripProps } from './summary-strip';
import { Button, IconButton } from './ui/button';
import { Sheet } from './ui/sheet';
import { DISMISS_KEYBOARD } from './ui/screen';
import { Text } from './ui/text';
import { EmptyState, ErrorState, ListSkeleton } from './ui/feedback';
import { SearchBar, Segmented } from './ui/misc';
import type { DateRangeFilter as DateRangeFilterState } from '@/hooks/use-date-range-filter';
import { choiceLabel } from '@/lib/date-range';
import { formatRange } from '@/lib/ist-date';
import { searchItems, sortByRecency, sortByValue, type SortValue } from '@/lib/list-sort';
import { useTheme } from '@/theme';

export interface ListSort<Item> {
  key: string;
  label: string;
  value: (item: Item) => SortValue;
  /** Words the direction for numbers or dates; text reads A to Z. */
  kind?: 'number' | 'date';
}

type SortChoice = { key: string; dir: 'asc' | 'desc' };
const NEWEST: SortChoice = { key: 'recency', dir: 'desc' };

export interface ListFilter<T extends string> {
  value: T;
  label: string;
  count?: number;
}

/**
 * Generic list screen body: search, sort, date filter, filter chips, totals,
 * pull-to-refresh, and the loading, empty and error states.
 *
 * Every list in the app routes through this, so search behaves the same
 * everywhere and no screen has to reimplement a loading state.
 */
export function ListBody<Item, FilterValue extends string = string>({
  items,
  isLoading,
  isError,
  errorMessage,
  onRefresh,
  refreshing,
  renderItem,
  keyExtractor,
  searchable = true,
  searchPlaceholder = 'Search…',
  searchFields,
  filters,
  filterValue,
  onFilterChange,
  dateFilter,
  fieldFilters,
  noun = 'records',
  summary,
  emptyTitle,
  emptyDescription,
  emptyActionLabel,
  onEmptyAction,
  header,
  toolbar,
  sortable = true,
  sorts,
  recencyKey,
  footerNote,
  footer,
  query: serverQuery,
  onQueryChange,
}: {
  items: Item[];
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  renderItem: (item: Item, index: number) => ReactNode;
  keyExtractor: (item: Item, index: number) => string;
  searchable?: boolean;
  searchPlaceholder?: string;
  /** Values matched against the query, per item. */
  searchFields?: (item: Item) => unknown[];
  filters?: ListFilter<FilterValue>[];
  filterValue?: FilterValue;
  onFilterChange?: (value: FilterValue) => void;
  dateFilter?: DateRangeFilterState;
  /** Filters by company, commodity, place… behind one button. The caller applies them to `items`. */
  fieldFilters?: Pick<FieldFilterState<never>, 'fields' | 'values' | 'count' | 'set' | 'clear'>;
  /** What the list holds, lower case plural: "GRNs". */
  noun?: string;
  /** Totals of the rows on show, after search and filters. */
  summary?: (visible: Item[]) => SummaryStripProps | null;
  emptyTitle: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  /** Rendered above the search bar — summary tiles, callouts. */
  header?: ReactNode;
  /** Rendered beside the date filter — extra filter buttons, export of the rows on show. */
  toolbar?: ReactNode | ((visible: Item[]) => ReactNode);
  sortable?: boolean;
  /** Orders offered besides newest and oldest. */
  sorts?: ListSort<Item>[];
  /** The time "newest" goes by, when it is not `createdAt`. */
  recencyKey?: (item: Item) => unknown;
  footerNote?: string;
  /** Rendered after the last row — paging. */
  footer?: ReactNode;
  /** Give both to search on the server instead of in the loaded rows. */
  query?: string;
  onQueryChange?: (query: string) => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [localQuery, setLocalQuery] = useState('');
  const query = onQueryChange ? (serverQuery ?? '') : localQuery;
  const setQuery = onQueryChange ?? setLocalQuery;
  const { apply, sortButton, sortSheet } = useListSort(sorts, recencyKey);

  const visible = useMemo(() => {
    const found = searchFields ? searchItems(items, query, searchFields) : items;
    return sortable ? apply(found) : [...found];
  }, [items, query, searchFields, sortable, apply]);

  if (isLoading) return <ListSkeleton />;
  if (isError && items.length === 0) return <ErrorState message={errorMessage} onRetry={onRefresh} />;

  const totals = visible.length > 0 ? summary?.(visible) : null;

  const listHeader = (
    <View style={{ gap: theme.spacing.md, paddingBottom: theme.spacing.md }}>
      {header}
      {searchable && (searchFields || onQueryChange) && (
        <SearchBar
          value={query}
          onChange={setQuery}
          placeholder={searchPlaceholder}
          right={sortable ? sortButton : undefined}
        />
      )}
      {(dateFilter || fieldFilters || toolbar) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.sm }}>
          {dateFilter && <DateRangeFilter filter={dateFilter} loading={refreshing && dateFilter.isActive} />}
          {fieldFilters && <FieldFilterButton filter={fieldFilters} found={visible.length} noun={noun} />}
          {typeof toolbar === 'function' ? toolbar(visible) : toolbar}
        </View>
      )}
      {filters && filterValue !== undefined && onFilterChange && (
        <Segmented value={filterValue} options={filters} onChange={onFilterChange} />
      )}
      {!onQueryChange && query.trim().length > 0 && (
        <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">
          {visible.length} of {items.length} match “{query.trim()}”
        </Text>
      )}
      {totals && <SummaryStrip {...totals} />}
    </View>
  );

  return (
    <>
      <FlatList
        data={visible}
        keyExtractor={keyExtractor}
        renderItem={({ item, index }) => (
          <Animated.View entering={index < 10 ? FadeInDown.delay(index * 22).duration(220) : undefined}>
            {renderItem(item, index)}
          </Animated.View>
        )}
        ListHeaderComponent={listHeader}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={DISMISS_KEYBOARD}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          padding: theme.spacing.lg,
          paddingBottom: insets.bottom + 96,
          gap: theme.spacing.md,
        }}
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={theme.colors.primary} />
          ) : undefined
        }
        ListEmptyComponent={
          query.trim() ? (
            <EmptyState
              icon="search-outline"
              title="No matches"
              description={`Nothing matched “${query.trim()}”. Try a shorter search.`}
              actionLabel="Clear search"
              actionIcon="close"
              onAction={() => setQuery('')}
            />
          ) : fieldFilters?.count ? (
            <EmptyState
              icon="funnel-outline"
              title="No matches"
              description={`No ${noun} match these filters.`}
              actionLabel="Clear filters"
              actionIcon="close"
              onAction={fieldFilters.clear}
            />
          ) : dateFilter?.isActive ? (
            <DateFilterEmpty filter={dateFilter} noun={noun} />
          ) : (
            <EmptyState
              title={emptyTitle}
              description={emptyDescription}
              actionLabel={emptyActionLabel}
              onAction={onEmptyAction}
            />
          )
        }
        ListFooterComponent={
          visible.length > 0 ? (
            <>
              {footer}
              {!!footerNote && (
                <Text variant="caption" tone="faint" style={{ textAlign: 'center', paddingTop: theme.spacing.lg }}>
                  {footerNote}
                </Text>
              )}
            </>
          ) : null
        }
      />
      {sortSheet}
    </>
  );
}

/** The order of a list: newest first to begin with, and a button to choose another. */
export function useListSort<Item>(sorts?: ListSort<Item>[], recencyKey?: (item: Item) => unknown) {
  const theme = useTheme();
  const [sort, setSort] = useState<SortChoice>(NEWEST);
  const [open, setOpen] = useState(false);
  const sorted = sort.key !== NEWEST.key || sort.dir !== NEWEST.dir;

  const apply = useCallback(
    (items: readonly Item[]): Item[] => {
      const custom = sorts?.find((option) => option.key === sort.key);
      if (custom) return sortByValue(items, custom.value, sort.dir);
      return sortByRecency(items, sort.dir === 'desc' ? 'newest' : 'oldest', recencyKey);
    },
    [sorts, sort, recencyKey]
  );

  return {
    apply,
    /** Whether an order other than the first was chosen. */
    sorted,
    sortButton: (
      <IconButton
        icon="swap-vertical"
        size={48}
        tone={sorted ? 'primary' : 'default'}
        accessibilityLabel={`Sort. ${sortLabel(sort, sorts)}`}
        onPress={() => setOpen(true)}
        style={{
          borderRadius: theme.radius.md,
          borderWidth: 1,
          borderColor: sorted ? theme.colors.primary : theme.colors.border,
          backgroundColor: theme.colors.surface,
        }}
      />
    ),
    sortSheet: <SortSheet open={open} onClose={() => setOpen(false)} sort={sort} sorts={sorts} onChange={setSort} />,
  };
}

/** What a list shows when the date filter leaves nothing — which would otherwise read as lost data. */
export function DateFilterEmpty({ filter, noun }: { filter: DateRangeFilterState; noun: string }) {
  if (!filter.range) return null;
  const days = filter.choice.kind === 'preset' ? ` (${formatRange(filter.range.from, filter.range.to)})` : '';
  return (
    <EmptyState
      icon="calendar-outline"
      title={`No ${noun} in this date range`}
      description={`${filter.fieldLabel}: ${choiceLabel(filter.choice)}${days}. Try a wider range, or show every date.`}
      actionLabel="Show all dates"
      actionIcon="refresh"
      onAction={filter.clear}
    />
  );
}

const DIRECTIONS = {
  text: { asc: 'A to Z', desc: 'Z to A' },
  number: { asc: 'low to high', desc: 'high to low' },
  date: { asc: 'oldest first', desc: 'newest first' },
};
const directionLabel = (option: { kind?: 'number' | 'date' }, dir: 'asc' | 'desc') =>
  DIRECTIONS[option.kind ?? 'text'][dir];

const sortLabel = (sort: SortChoice, sorts?: { key: string; label: string; kind?: 'number' | 'date' }[]) => {
  const custom = sorts?.find((option) => option.key === sort.key);
  if (!custom) return sort.dir === 'desc' ? 'Newest first' : 'Oldest first';
  return `${custom.label}, ${directionLabel(custom, sort.dir)}`;
};

function SortSheet({
  open,
  onClose,
  sort,
  sorts = [],
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  sort: SortChoice;
  sorts?: { key: string; label: string; kind?: 'number' | 'date' }[];
  onChange: (sort: SortChoice) => void;
}) {
  const theme = useTheme();
  const row = (label: string, choice: SortChoice, hint?: string) => {
    const on = sort.key === choice.key && sort.dir === choice.dir;
    return (
      <Pressable
        key={`${choice.key}-${choice.dir}`}
        accessibilityRole="radio"
        aria-checked={on}
        accessibilityLabel={hint ? `${label}, ${hint}` : label}
        onPress={() => {
          onChange(choice);
          onClose();
        }}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 48,
          paddingHorizontal: theme.spacing.md,
          borderRadius: theme.radius.md,
          backgroundColor: on ? theme.colors.primarySoft : pressed ? theme.colors.surfaceAlt : 'transparent',
        })}
      >
        <Text variant={on ? 'bodyStrong' : 'body'} tone={on ? 'primary' : 'default'} style={{ flex: 1 }}>
          {label}
          {hint ? <Text tone="muted">{`  ${hint}`}</Text> : null}
        </Text>
        {on && <Ionicons name="checkmark" size={19} color={theme.colors.primary} />}
      </Pressable>
    );
  };

  return (
    <Sheet open={open} onClose={onClose} title="Sort">
      <ScrollView contentContainerStyle={{ paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.md }}>
        {row('Newest first', NEWEST)}
        {row('Oldest first', { key: 'recency', dir: 'asc' })}
        {sorts.flatMap((option) => [
          row(option.label, { key: option.key, dir: 'asc' }, directionLabel(option, 'asc')),
          row(option.label, { key: option.key, dir: 'desc' }, directionLabel(option, 'desc')),
        ])}
      </ScrollView>
    </Sheet>
  );
}

/** Previous / next for lists the server hands out a page at a time. */
export function Pager({
  meta,
  noun,
  onChange,
}: {
  meta?: { page: number; total: number; totalPages: number };
  noun: string;
  onChange: (page: number) => void;
}) {
  const theme = useTheme();
  if (!meta || meta.totalPages <= 1) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, paddingTop: theme.spacing.md }}>
      <Text variant="caption" tone="muted" style={{ flex: 1 }} accessibilityLiveRegion="polite">
        Page {meta.page} of {meta.totalPages} · {meta.total} {noun}
      </Text>
      <Button label="Previous" variant="outline" disabled={meta.page <= 1} onPress={() => onChange(meta.page - 1)} />
      <Button
        label="Next"
        variant="outline"
        disabled={meta.page >= meta.totalPages}
        onPress={() => onChange(meta.page + 1)}
      />
    </View>
  );
}

/** Floating create button. Sits above the tab bar, thumb-reachable. */
export function Fab({
  onPress,
  icon = 'add',
  label,
  offset = 0,
}: {
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  label?: string;
  offset?: number;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? 'Create'}
      onPress={() => {
        if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onPress();
      }}
      style={({ pressed }) => [
        styles.fab,
        theme.shadow(3),
        {
          bottom: insets.bottom + 20 + offset,
          right: theme.spacing.lg,
          backgroundColor: pressed ? theme.colors.primaryPressed : theme.colors.primary,
          borderRadius: theme.radius.pill,
          paddingHorizontal: label ? theme.spacing.lg : 0,
          width: label ? undefined : 56,
          height: 56,
          gap: theme.spacing.sm,
        },
      ]}
    >
      <Ionicons name={icon} size={24} color={theme.colors.primaryText} />
      {!!label && (
        <Text variant="bodyStrong" style={{ color: theme.colors.primaryText }}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** Action list presented from a row's overflow menu. */
export function ActionSheet({
  open,
  onClose,
  title,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  actions: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    /** What it does, when the label alone does not say. */
    description?: string;
    onPress: () => void;
    tone?: 'default' | 'danger';
    disabled?: boolean;
    /** Shown instead of the action when disabled — explains the lock. */
    disabledReason?: string;
  }[];
}) {
  const theme = useTheme();

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <View style={{ paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.md }}>
        {actions.map((action) => (
          <Pressable
            key={action.label}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            accessibilityHint={action.disabled ? action.disabledReason : action.description}
            aria-disabled={action.disabled}
            disabled={action.disabled}
            onPress={() => {
              onClose();
              // Let the sheet's exit animation start before the next screen
              // pushes, so the transition doesn't stutter.
              setTimeout(action.onPress, 120);
            }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.md,
              minHeight: 48,
              paddingVertical: theme.spacing.md,
              paddingHorizontal: theme.spacing.md,
              borderRadius: theme.radius.md,
              backgroundColor: pressed ? theme.colors.surfaceAlt : 'transparent',
              opacity: action.disabled ? 0.6 : 1,
            })}
          >
            <Ionicons
              name={action.icon}
              size={20}
              color={action.tone === 'danger' ? theme.colors.danger : theme.colors.mutedText}
            />
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="body" tone={action.tone === 'danger' ? 'danger' : 'default'}>
                {action.label}
              </Text>
              {!!(action.disabled ? action.disabledReason : action.description) && (
                <Text variant="caption" tone="faint">
                  {action.disabled ? action.disabledReason : action.description}
                </Text>
              )}
            </View>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  fab: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
});
