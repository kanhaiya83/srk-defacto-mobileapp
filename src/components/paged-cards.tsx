import { useMemo, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { useListSort, type ListSort } from './list-screen';
import { Button } from './ui/button';
import { Card } from './ui/card';
import { SearchBar } from './ui/misc';
import { Text } from './ui/text';
import { searchItems } from '@/lib/list-sort';
import { useTheme } from '@/theme';

/** Cards shown at first, and how many "Show more" adds. */
const PAGE = 15;

/**
 * A searchable run of cards inside a scrolling screen, where a virtual list
 * cannot go: the first few, and a button for more.
 */
export function PagedCards<Item>({
  items,
  keyOf,
  render,
  empty,
  sorts,
  searchFields,
  placeholder,
  summary,
}: {
  items: Item[];
  keyOf: (item: Item, index: number) => string;
  render: (item: Item) => ReactNode;
  empty: string;
  /** Without them the items stay in the order they come. */
  sorts?: ListSort<Item>[];
  searchFields?: (item: Item) => unknown[];
  placeholder?: string;
  /** Totals of what the search leaves. */
  summary?: (found: Item[]) => ReactNode;
}) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const { apply, sorted, sortButton, sortSheet } = useListSort(sorts);

  const found = useMemo(() => {
    const matching: readonly Item[] = searchFields ? searchItems(items, query, searchFields) : items;
    return sorted ? apply(matching) : [...matching];
  }, [items, query, searchFields, sorted, apply]);

  return (
    <View style={{ gap: theme.spacing.md }}>
      {searchFields && items.length > 1 && (
        <SearchBar value={query} onChange={setQuery} placeholder={placeholder} right={sorts ? sortButton : undefined} />
      )}
      {found.length === 0 ? (
        <Card>
          <Text tone="muted">{query.trim() ? `Nothing matches “${query.trim()}”.` : empty}</Text>
        </Card>
      ) : (
        summary?.(found)
      )}
      {found.slice(0, shown).map((item, index) => (
        <View key={keyOf(item, index)}>{render(item)}</View>
      ))}
      {found.length > shown && (
        <Button
          label={`Show ${Math.min(PAGE, found.length - shown)} more of ${found.length}`}
          variant="outline"
          fullWidth
          onPress={() => setShown(shown + PAGE)}
        />
      )}
      {sortSheet}
    </View>
  );
}
