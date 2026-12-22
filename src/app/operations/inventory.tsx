import { useMemo, useState } from 'react';
import { RefreshControl, View } from 'react-native';

import { usePendingInward } from '@/api/inventory-reports-api';
import { useLots, useStockLedgerAll } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { IconButton } from '@/components/ui/button';
import { ErrorState, ListSkeleton } from '@/components/ui/feedback';
import { Callout, Segmented } from '@/components/ui/misc';
import { Body, Header, Screen } from '@/components/ui/screen';
import { AnalyticsTab } from '@/features/inventory/analytics-tab';
import { GroupsTab } from '@/features/inventory/groups-tab';
import {
  applyFilters,
  buildLookupMaps,
  computeCommodityLevels,
  defaultFilters,
  lowStockCommodityIdSet,
  type FilterState,
} from '@/features/inventory/helpers';
import { LocationsTab } from '@/features/inventory/locations-tab';
import { LotsTab } from '@/features/inventory/lots-tab';
import { PendingTab } from '@/features/inventory/pending-tab';
import { SettingsSheet } from '@/features/inventory/settings-sheet';
import { StockTab } from '@/features/inventory/stock-tab';
import { VendorsTab } from '@/features/inventory/vendors-tab';
import { YearTab } from '@/features/inventory/year-tab';
import { useMasterLookups } from '@/features/operations/lookups';
import { CREATED_ON_FIELD, useDateRangeFilter } from '@/hooks/use-date-range-filter';
import { usePermissions } from '@/hooks/use-permissions';
import { formatDateTime } from '@/lib/format';
import { useInventoryPrefs } from '@/store/inventory-prefs-store';
import { useTheme } from '@/theme';

type Tab = 'stock' | 'lots' | 'locations' | 'groups' | 'analytics' | 'pending' | 'vendors' | 'year';

/** All stock, and the reports made from it. */
export default function InventoryScreen() {
  const theme = useTheme();
  const { can } = usePermissions();
  const lookups = useMasterLookups();
  const ledger = useStockLedgerAll();
  const seesLots = can('lot:read');
  const lots = useLots(undefined, seesLots);
  const pending = usePendingInward();
  const [tab, setTab] = useState<Tab>('stock');
  const [filters, setFilters] = useState<FilterState>(defaultFilters);
  const [settings, setSettings] = useState(false);
  const dateFilter = useDateRangeFilter({ storageKey: 'inventory', fields: CREATED_ON_FIELD });
  const reorderLevels = useInventoryPrefs((state) => state.reorderLevels);

  const { raw } = lookups;
  const maps = useMemo(
    () =>
      buildLookupMaps(
        raw.commodities,
        raw.companies,
        raw.companyGroups,
        raw.grades,
        raw.bagTypes,
        raw.bagTypeConfigs,
        raw.bagGrades,
        raw.locations
      ),
    [raw]
  );
  const entries = useMemo(() => ledger.data ?? [], [ledger.data]);
  // Against all stock, so that filtering never changes what counts as low.
  const levels = useMemo(() => computeCommodityLevels(entries, maps, reorderLevels), [entries, maps, reorderLevels]);
  const lowStock = useMemo(() => lowStockCommodityIdSet(levels), [levels]);
  const filtered = useMemo(
    () => applyFilters(entries, filters, maps, lowStock, dateFilter.query),
    [entries, filters, maps, lowStock, dateFilter.query]
  );
  const narrowed = filtered.length < applyFilters(entries, defaultFilters, maps).length;

  const refresh = () => {
    void ledger.refetch();
    void pending.refetch();
    if (seesLots) void lots.refetch();
  };
  const refreshing = ledger.isRefetching || pending.isRefetching;
  const arrivals = (pending.data?.totals.grn_count ?? 0) + (pending.data?.totals.wbi_count ?? 0);

  return (
    <Screen>
      <Header
        title="Inventory"
        subtitle={ledger.dataUpdatedAt ? `Updated ${formatDateTime(new Date(ledger.dataUpdatedAt).toISOString())}` : ''}
        right={
          <IconButton
            icon="settings-outline"
            size={44}
            accessibilityLabel="Inventory settings"
            onPress={() => setSettings(true)}
          />
        }
      />
      <View style={{ paddingLeft: theme.spacing.lg, paddingBottom: theme.spacing.sm }}>
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'stock', label: 'Stock' },
            ...(seesLots ? [{ value: 'lots' as const, label: 'By lot' }] : []),
            { value: 'locations', label: 'By location' },
            { value: 'groups', label: 'Grouped' },
            { value: 'analytics', label: 'Charts' },
            { value: 'pending', label: 'Arriving', count: arrivals || undefined },
            { value: 'vendors', label: 'Vendors' },
            { value: 'year', label: 'Financial year' },
          ]}
        />
      </View>

      {ledger.isLoading ? (
        <ListSkeleton />
      ) : ledger.isError && !ledger.data ? (
        <ErrorState message={getErrorMessage(ledger.error)} onRetry={() => void ledger.refetch()} />
      ) : tab === 'stock' ? (
        <StockTab
          entries={entries}
          filtered={filtered}
          filters={filters}
          onFilters={setFilters}
          dateFilter={dateFilter}
          maps={maps}
          lookups={lookups}
          levels={levels}
          lowStock={lowStock}
          onSettings={() => setSettings(true)}
          onRefresh={refresh}
          refreshing={refreshing}
        />
      ) : (
        <Body
          key={tab}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={theme.colors.primary} />
          }
        >
          {(tab === 'groups' || tab === 'analytics') && narrowed && (
            <Callout
              title={`Only the ${filtered.length} entries that match your filters`}
              description="Change them on the Stock tab."
            />
          )}
          {tab === 'lots' && <LotsTab entries={entries} lots={lots.data ?? []} maps={maps} />}
          {tab === 'locations' && <LocationsTab entries={entries} maps={maps} />}
          {tab === 'groups' && <GroupsTab entries={filtered} maps={maps} lowStock={lowStock} />}
          {tab === 'analytics' && <AnalyticsTab entries={filtered} lots={lots.data ?? []} maps={maps} />}
          {tab === 'pending' && <PendingTab maps={maps} />}
          {tab === 'vendors' && <VendorsTab maps={maps} />}
          {tab === 'year' && <YearTab lookups={lookups} />}
        </Body>
      )}
      {settings && <SettingsSheet levels={levels} onClose={() => setSettings(false)} />}
    </Screen>
  );
}
