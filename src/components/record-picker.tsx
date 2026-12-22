import { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { EmptyState, Loading } from './ui/feedback';
import { SearchBar } from './ui/misc';
import { DISMISS_KEYBOARD } from './ui/screen';
import { Sheet } from './ui/sheet';
import { Text } from './ui/text';
import { searchItems } from '@/lib/list-sort';
import { useTheme } from '@/theme';

export interface PickerRow {
  title: string;
  /** Shown at the right of the title, e.g. "120 bags". */
  value?: string;
  /** Smaller lines under the title. */
  lines?: (string | undefined | null | false)[];
  /** Why this one cannot be chosen. */
  disabledReason?: string;
}

/** A searchable sheet to choose one existing record from, e.g. the weigh-in a GRN is for. */
export function RecordPicker<Item extends { _id: string }>({
  open,
  onClose,
  title,
  subtitle,
  items,
  loading,
  row,
  onPick,
  searchPlaceholder = 'Search…',
  emptyTitle,
  emptyDescription,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  items: Item[];
  loading?: boolean;
  row: (item: Item) => PickerRow;
  onPick: (item: Item) => void;
  searchPlaceholder?: string;
  emptyTitle: string;
  emptyDescription?: string;
}) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const found = useMemo(
    () =>
      searchItems(items, query, (item) => {
        const { title: name, value, lines = [] } = row(item);
        return [name, value, ...lines.map((line) => line || undefined)];
      }),
    [items, query, row]
  );

  return (
    <Sheet open={open} onClose={onClose} title={title} subtitle={subtitle}>
      {loading ? (
        <View style={{ height: 160 }}>
          <Loading label="Loading…" />
        </View>
      ) : items.length === 0 ? (
        <EmptyState icon="file-tray-outline" title={emptyTitle} description={emptyDescription} />
      ) : (
        <>
          <View style={{ paddingHorizontal: theme.spacing.lg, paddingBottom: theme.spacing.md }}>
            <SearchBar value={query} onChange={setQuery} placeholder={searchPlaceholder} />
          </View>
          <FlatList
            data={found}
            keyExtractor={(item) => item._id}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={DISMISS_KEYBOARD}
            contentContainerStyle={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.sm }}
            ListEmptyComponent={
              <Text tone="muted" style={{ textAlign: 'center', padding: theme.spacing.xl }}>
                Nothing matches “{query.trim()}”.
              </Text>
            }
            renderItem={({ item }) => {
              const { title: name, value, lines = [], disabledReason } = row(item);
              const shown = [...lines.filter(Boolean), disabledReason].filter(Boolean) as string[];
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={[name, value, ...shown].filter(Boolean).join(', ')}
                  disabled={Boolean(disabledReason)}
                  aria-disabled={Boolean(disabledReason)}
                  onPress={() => {
                    setQuery('');
                    onPick(item);
                  }}
                  style={({ pressed }) => ({
                    gap: 3,
                    padding: theme.spacing.md,
                    borderRadius: theme.radius.md,
                    backgroundColor: pressed ? theme.colors.surfaceActive : theme.colors.surfaceAlt,
                    opacity: disabledReason ? 0.6 : 1,
                  })}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing.md }}>
                    <Text variant="bodyStrong" style={{ flexShrink: 1 }}>
                      {name}
                    </Text>
                    {!!value && (
                      <Text variant="bodyStrong" tone="primary" numeric>
                        {value}
                      </Text>
                    )}
                  </View>
                  {shown.map((line) => (
                    <Text key={line} variant="caption" tone="muted">
                      {line}
                    </Text>
                  ))}
                </Pressable>
              );
            }}
          />
        </>
      )}
    </Sheet>
  );
}
