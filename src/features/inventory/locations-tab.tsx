import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { EntryCard } from './stock-tab';
import { EntrySheet } from './entry-sheet';
import { computeTotals, resolveId, type LookupMaps } from './helpers';
import { useUnits } from './use-units';
import type { StockLedgerEntry } from '@/api/operations-api';
import { PagedCards } from '@/components/paged-cards';
import { Card } from '@/components/ui/card';
import { Accordion } from '@/components/ui/misc';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

interface Place {
  id: string;
  name: string;
  entries: StockLedgerEntry[];
  totals: ReturnType<typeof computeTotals>;
}

const UNASSIGNED = 'unassigned';

/** Places with their entries, those with the most available first. */
function placesOf(
  entries: StockLedgerEntry[],
  idOf: (entry: StockLedgerEntry) => string,
  nameOf: (id: string) => string | undefined
): Place[] {
  const groups = new Map<string, StockLedgerEntry[]>();
  for (const entry of entries) {
    const id = idOf(entry);
    const group = groups.get(id);
    if (group) group.push(entry);
    else groups.set(id, [entry]);
  }
  return Array.from(groups, ([id, group]) => ({
    id,
    name: id === UNASSIGNED ? 'No sub-location' : (nameOf(id) ?? id),
    entries: group,
    totals: computeTotals(group),
  })).sort((a, b) => b.totals.available_bags - a.totals.available_bags);
}

/** What lies where: warehouses, their sub-locations, and the entries in each. */
export function LocationsTab({ entries, maps }: { entries: StockLedgerEntry[]; maps: LookupMaps }) {
  const theme = useTheme();
  const { weight } = useUnits();
  const [selected, setSelected] = useState<StockLedgerEntry | null>(null);
  const places = useMemo(
    () =>
      placesOf(
        entries.filter((entry) => maps.location.has(resolveId(entry.location_id))),
        (entry) => resolveId(entry.location_id),
        (id) => maps.location.get(id)
      ),
    [entries, maps]
  );
  const caption = ({ totals }: Place) =>
    `${formatNumber(totals.total_bags)} bags · ${weight(totals.total_weight)} · ${formatNumber(totals.available_bags)} bags available`;

  return (
    <>
      <PagedCards
        items={places}
        keyOf={(place) => place.id}
        empty="No stock is in a warehouse."
        placeholder="Search warehouse…"
        searchFields={(place) => [place.name]}
        render={(place) => (
          <Card>
            <Accordion title={place.name} caption={caption(place)}>
              <View style={{ gap: theme.spacing.sm, paddingLeft: theme.spacing.md }}>
                {placesOf(
                  place.entries,
                  (entry) => entry.sub_location_id || UNASSIGNED,
                  (id) => maps.subLocation.get(place.id)?.get(id)
                ).map((sub) => (
                  <Accordion key={sub.id} title={sub.name} caption={caption(sub)}>
                    <PagedCards
                      items={sub.entries}
                      keyOf={(entry) => entry._id}
                      empty=""
                      render={(entry) => <EntryCard entry={entry} maps={maps} onPress={() => setSelected(entry)} />}
                    />
                  </Accordion>
                ))}
              </View>
            </Accordion>
          </Card>
        )}
      />
      <EntrySheet entry={selected} maps={maps} onClose={() => setSelected(null)} />
    </>
  );
}
