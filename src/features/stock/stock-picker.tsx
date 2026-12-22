import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { QuantitySheet, type QuantitySheetProps } from './quantity-sheet';
import type { StockRow, StockSource } from './rows';
import { StockTags } from './stock-tags';
import { useListSort, type ListSort } from '@/components/list-screen';
import { SummaryStrip } from '@/components/summary-strip';
import { Button } from '@/components/ui/button';
import { Card, SectionHeader } from '@/components/ui/card';
import { SearchBar } from '@/components/ui/misc';
import { Text } from '@/components/ui/text';
import { formatCurrency, formatDate, formatNumber } from '@/lib/format';
import { searchItems } from '@/lib/list-sort';
import { stockSourceLabel } from '@/lib/stock-source';
import { useTheme } from '@/theme';

/** Entries shown at first, and how many "Show more" adds: a page of cards is not a virtual list. */
const PAGE = 15;

const SORTS: ListSort<StockSource>[] = [
  { key: 'entry', label: 'Entry', value: (item) => item.entryNo },
  { key: 'source', label: 'Source', value: (item) => stockSourceLabel(item.source) },
  { key: 'company', label: 'Company', value: (item) => item.company },
  { key: 'grade', label: 'Grade', value: (item) => item.grade },
  { key: 'place', label: 'Location', value: (item) => item.place },
  { key: 'left', label: 'Bags available', kind: 'number', value: (item) => item.left.bags },
  {
    key: 'perBag',
    label: 'Kg per bag',
    kind: 'number',
    value: (item) => (item.left.bags ? item.left.weight / item.left.bags : null),
  },
  { key: 'rate', label: 'Rate per kg', kind: 'number', value: (item) => item.rate },
];

/**
 * Stock to take bags from. Each entry opens a sheet for the quantity, instead
 * of the web client's row of four inputs.
 */
export function StockPicker({
  title,
  caption,
  stock,
  loading,
  empty,
  from,
  date,
  noDate,
  toolbar,
  action,
  verb = 'Add',
  disabled,
  onTake,
}: {
  title: string;
  caption?: string;
  /** With what has been taken already held back. */
  stock: StockSource[];
  loading?: boolean;
  empty: string;
  from?: QuantitySheetProps['from'];
  /** The day a new row starts with; today when left out. */
  date?: string;
  /** The rows have no day of their own. */
  noDate?: boolean;
  /** Filters, under the search box. */
  toolbar?: ReactNode;
  /** Beside the title. */
  action?: ReactNode;
  /** What the button says: "Add", "Consume". */
  verb?: string;
  disabled?: boolean;
  /** Resolves false when the bags were not taken, to keep the sheet open. */
  onTake: (row: Omit<StockRow, 'key' | 'id'>, entry: StockSource) => void | Promise<boolean>;
}) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [picked, setPicked] = useState<string | null>(null);
  const { apply, sortButton, sortSheet } = useListSort(SORTS);

  const found = useMemo(
    () =>
      apply(
        searchItems(stock, query, (item) => [
          `#${item.entryNo}`,
          item.grade,
          item.company,
          item.place,
          item.lotRef,
          stockSourceLabel(item.source),
        ])
      ),
    [apply, stock, query]
  );
  const total = found.reduce(
    (sum, { left, rate }) => ({
      bags: sum.bags + left.bags,
      weight: sum.weight + left.weight,
      amount: sum.amount + left.weight * rate,
    }),
    { bags: 0, weight: 0, amount: 0 }
  );
  const entry = stock.find((item) => item.id === picked);

  return (
    <View style={{ gap: theme.spacing.md }}>
      <SectionHeader title={title} caption={caption} action={action} />
      {stock.length > 0 && (
        <SearchBar value={query} onChange={setQuery} placeholder="Search entry, grade, location…" right={sortButton} />
      )}
      {toolbar}
      {found.length === 0 ? (
        <Card>
          <Text tone="muted">
            {loading ? 'Loading stock…' : query.trim() ? `Nothing matches “${query.trim()}”.` : empty}
          </Text>
        </Card>
      ) : (
        <SummaryStrip title="Available" {...total} />
      )}
      {found.slice(0, shown).map((item) => {
        const { bags, weight } = item.left;
        return (
          <Card key={item.id}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text variant="bodyStrong">{`#${item.entryNo} · ${item.grade}`}</Text>
                <Text variant="caption" tone="muted">
                  {[item.company, item.place, item.createdAt && formatDate(item.createdAt)].filter(Boolean).join(' · ')}
                </Text>
                <Text numeric>
                  {`${formatNumber(bags)} of ${formatNumber(item.original)} bags · ${formatNumber(weight)} kg`}
                </Text>
                <Text variant="caption" tone="muted" numeric>
                  {[
                    bags > 0 && `${formatNumber(weight / bags)} kg each`,
                    item.rate > 0 && `${formatCurrency(item.rate)}/kg`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <StockTags id={item.id} entryNo={item.entryNo} source={item.source} lotRef={item.lotRef} />
              </View>
              <Button
                label={bags > 0 ? verb : 'None left'}
                accessibilityLabel={bags > 0 ? `${verb} from #${item.entryNo}, ${item.grade}` : undefined}
                icon={bags > 0 ? 'add' : undefined}
                variant="outline"
                size="sm"
                disabled={disabled || bags <= 0}
                onPress={() => setPicked(item.id)}
              />
            </View>
          </Card>
        );
      })}
      {found.length > shown && (
        <Button
          label={`Show ${Math.min(PAGE, found.length - shown)} more of ${found.length}`}
          variant="outline"
          fullWidth
          onPress={() => setShown(shown + PAGE)}
        />
      )}

      {entry && (
        <QuantitySheet
          title={`${verb} from #${entry.entryNo}`}
          subtitle={[entry.grade, entry.company, entry.place].filter(Boolean).join(' · ')}
          max={entry.left}
          from={from}
          date={date}
          noDate={noDate}
          submitLabel={`${verb} bags`}
          onSubmit={(quantity) => onTake({ ledger: entry.id, ...quantity }, entry)}
          onClose={() => setPicked(null)}
        />
      )}
      {sortSheet}
    </View>
  );
}
