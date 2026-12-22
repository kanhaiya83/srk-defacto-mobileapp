import { useState } from 'react';
import { View } from 'react-native';

import type { StockSource } from './rows';
import { Field } from '@/components/ui/field';
import { Select } from '@/components/ui/select';
import type { MasterLookups } from '@/features/operations/lookups';
import { useTheme } from '@/theme';

/** Grade and location filters for a stock picker, side by side. */
export function useStockFilters(lookups: MasterLookups, commodityId: string | string[]) {
  const theme = useTheme();
  const [grade, setGrade] = useState('');
  const [location, setLocation] = useState('');
  return {
    filter: (stock: StockSource[]) =>
      stock.filter((entry) => (!grade || entry.gradeId === grade) && (!location || entry.locationId === location)),
    clear: () => setGrade(''),
    toolbar: (
      <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
        <Field label="Grade" style={{ flex: 1 }}>
          <Select
            value={grade}
            options={[commodityId].flat().flatMap((id) => lookups.gradeOptionsFor(id))}
            onChange={setGrade}
            title="Grade"
            placeholder="All grades"
            clearable
          />
        </Field>
        <Field label="Location" style={{ flex: 1 }}>
          <Select
            value={location}
            options={lookups.locationOptions}
            onChange={setLocation}
            title="Location"
            placeholder="All locations"
            clearable
          />
        </Field>
      </View>
    ),
  };
}
