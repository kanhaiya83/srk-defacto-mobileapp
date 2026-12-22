import type { MasterLookups } from './lookups';
import type { FieldFilter } from '@/hooks/use-field-filters';

export interface GoodsPlace {
  company?: string | null;
  commodity?: string | null;
  grade?: string | null;
  location?: string | null;
  subLocation?: string | null;
}

/** Filters by company, goods and place, for lists whose rows hold one or more lots of goods. */
export const goodsFilters = <Item>(
  lookups: MasterLookups,
  placesOf: (item: Item) => GoodsPlace[]
): FieldFilter<Item>[] => {
  const all = (key: keyof GoodsPlace) => (item: Item) => placesOf(item).map((place) => place[key]);
  return [
    { key: 'company', label: 'Company', options: lookups.companyOptions, of: all('company') },
    { key: 'commodity', label: 'Commodity', options: lookups.commodityOptions, of: all('commodity') },
    {
      key: 'grade',
      label: 'Grade',
      parent: 'commodity',
      options: ({ commodity }) => lookups.gradeOptionsFor(commodity),
      of: all('grade'),
    },
    { key: 'location', label: 'Location', options: lookups.locationOptions, of: all('location') },
    {
      key: 'subLocation',
      label: 'Sub-location',
      parent: 'location',
      options: ({ location }) => lookups.subLocationOptionsFor(location),
      of: all('subLocation'),
    },
  ];
};
