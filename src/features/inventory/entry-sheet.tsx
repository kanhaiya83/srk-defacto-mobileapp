import { useState } from 'react';
import { View } from 'react-native';

import {
  availableValue,
  fmtCurrency,
  getEntryAgeDays,
  getStockBreakdown,
  ownerLabel,
  resolveBagLabel,
  resolveId,
  resolveLocation,
  resolveName,
  stockSourceLabel,
  type LookupMaps,
} from './helpers';
import { useUnits } from './use-units';
import { useMemoSummary } from '@/api/memo-api';
import { originSourceLabel, type StockLedgerEntry } from '@/api/operations-api';
import { LegendKey, ShareBar } from '@/components/share-bar';
import { DetailRow, Segmented } from '@/components/ui/misc';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { StockMemos } from '@/features/memos/stock-memos';
import { StockHistory } from '@/features/stock/stock-history';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

/** The document an entry came from. */
function originOf(entry: StockLedgerEntry): string {
  const pick = (value: any, ...fields: string[]) => {
    if (!value || typeof value !== 'object') return String(value ?? '').slice(-6);
    const field = fields.find((name) => value[name] !== undefined && value[name] !== null);
    return field ? String(value[field]) : String(value._id ?? '').slice(-6);
  };
  switch (entry.source_type) {
    case 'INWARD':
      return entry.inward_id ? `Inward ${pick(entry.inward_id, 'entry_no', 'inward_no')}` : '';
    case 'LOT_OUTPUT':
      return entry.lot_id ? `Lot #${pick(entry.lot_id, 'lot_no')}` : '';
    case 'TRANSFER': {
      const from = pick(entry.transfer_from_id ?? entry.transfer_id, 'entry_no');
      return from ? `From ${from}` : 'Transfer';
    }
    default:
      return 'Initial Stock';
  }
}

export const entryParts = (entry: StockLedgerEntry) => {
  const parts = getStockBreakdown(entry);
  return [
    { label: 'Available', value: parts.available_bags, weight: parts.available_weight, series: 0 },
    {
      label: 'Allocated',
      value: parts.prelot_bags + parts.preoutward_bags,
      weight: parts.prelot_weight + parts.preoutward_weight,
      series: 1,
      note:
        parts.prelot_bags && parts.preoutward_bags
          ? `${formatNumber(parts.prelot_bags)} for pre-lots, ${formatNumber(parts.preoutward_bags)} for pre-outwards`
          : parts.prelot_bags
            ? 'For pre-lots'
            : parts.preoutward_bags
              ? 'For pre-outwards'
              : undefined,
    },
    { label: 'Consumed by lots', value: parts.consumed_bags, weight: parts.consumed_weight, series: 2 },
    { label: 'Dispatched', value: parts.dispatched_bags, weight: parts.dispatched_weight, series: 3 },
    { label: 'Transferred out', value: parts.transferred_bags, weight: parts.transferred_weight, series: 4 },
  ];
};

/** All about one stock entry: where its bags are, how they moved, and its memos. */
export function EntrySheet({
  entry,
  maps,
  onClose,
}: {
  entry: StockLedgerEntry | null;
  maps: LookupMaps;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={entry !== null}
      onClose={onClose}
      title={entry ? `Stock #${entry.entry_no}` : ''}
      subtitle={
        entry
          ? `${resolveName(entry.commodity_id, maps.commodity, 'commodity_name')} · ${resolveName(entry.grade_id, maps.grade, 'grade_name')}`
          : undefined
      }
    >
      {entry && <Contents key={entry._id} entry={entry} maps={maps} />}
    </Sheet>
  );
}

function Contents({ entry, maps }: { entry: StockLedgerEntry; maps: LookupMaps }) {
  const theme = useTheme();
  const { weight } = useUnits();
  const [view, setView] = useState<'breakdown' | 'history' | 'memos'>('breakdown');
  const { data: memos } = useMemoSummary(entry._id);
  const parts = entryParts(entry);
  const age = getEntryAgeDays(entry);
  const bagWeight = maps.bagConfig.get(resolveId(entry.bag_type_id))?.bag_weight;
  const cameFrom =
    entry.source_type === 'INITIAL_STOCK' || entry.source_type === 'TRANSFER'
      ? originSourceLabel(entry.origin_source)
      : '';

  return (
    <SheetBody>
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: 'breakdown', label: 'Breakdown' },
          { value: 'history', label: 'History' },
          { value: 'memos', label: 'Memos', count: memos?.counts.total || undefined },
        ]}
      />
      {view === 'history' && <StockHistory stockLedgerId={entry._id} />}
      {view === 'memos' && <StockMemos stockLedgerId={entry._id} />}
      {view === 'breakdown' && (
        <>
          <View style={{ gap: theme.spacing.md }}>
            <ShareBar parts={parts} height={18} />
            {parts.map((part) => (
              <View key={part.label} accessible style={{ flexDirection: 'row', gap: theme.spacing.md }}>
                <View style={{ flex: 1, gap: 1 }}>
                  <LegendKey label={part.label} series={part.series} />
                  {!!part.note && (
                    <Text variant="micro" tone="muted" style={{ marginLeft: 16 }}>
                      {part.note}
                    </Text>
                  )}
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text variant={part.series === 0 ? 'bodyStrong' : 'body'} numeric>
                    {`${formatNumber(part.value)} bags`}
                  </Text>
                  <Text variant="caption" tone="muted" numeric>
                    {`${weight(part.weight)} · ${Math.round((part.value / (entry.original_bags || 1)) * 100)}%`}
                  </Text>
                </View>
              </View>
            ))}
          </View>
          <View>
            <DetailRow
              label="Received"
              value={`${formatNumber(entry.original_bags)} bags, ${weight(entry.original_weight)}`}
            />
            <DetailRow label="Received value" value={fmtCurrency(entry.original_amount)} />
            <DetailRow label="Available value" value={fmtCurrency(availableValue(entry))} emphasis />
            <DetailRow label="Rate" value={`${fmtCurrency(entry.rate_per_kg)}/kg`} />
            <DetailRow
              label="Weight per bag"
              value={entry.weight_per_bag ? `${formatNumber(entry.weight_per_bag)} kg` : undefined}
            />
            <DetailRow label="Bag type" value={resolveBagLabel(entry.bag_type_id, maps)} />
            {!!bagWeight && <DetailRow label="Empty bag weight" value={`${bagWeight} kg`} />}
            <DetailRow label="Location" value={resolveLocation(entry.location_id, entry.sub_location_id, maps)} />
            <DetailRow label={entry.company_id ? 'Company' : 'Company group'} value={ownerLabel(entry, maps)} />
            {!!entry.supplier_names?.length && <DetailRow label="Supplier" value={entry.supplier_names.join(', ')} />}
            <DetailRow label="Source" value={stockSourceLabel(entry)} />
            <DetailRow label="Made from" value={originOf(entry)} />
            {!!entry.lot_ref && <DetailRow label="Old lot no." value={entry.lot_ref} />}
            {!!cameFrom && <DetailRow label="Came from" value={cameFrom} />}
            <DetailRow label="Age" value={age === null ? undefined : `${age} ${age === 1 ? 'day' : 'days'}`} />
            <DetailRow label="Created" value={formatDateTime(entry.createdAt)} />
            <DetailRow label="Updated" value={formatDateTime(entry.updatedAt)} />
          </View>
        </>
      )}
    </SheetBody>
  );
}
