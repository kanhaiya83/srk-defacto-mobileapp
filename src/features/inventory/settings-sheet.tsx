import { useState } from 'react';
import { View } from 'react-native';

import type { CommodityLevel } from './helpers';
import { useUnits } from './use-units';
import { Button } from '@/components/ui/button';
import { Field, NumberInput } from '@/components/ui/field';
import { SearchBar, Segmented } from '@/components/ui/misc';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { toast } from '@/components/ui/toast';
import { searchItems } from '@/lib/list-sort';
import { useInventoryPrefs, type WeightUnit } from '@/store/inventory-prefs-store';
import { useTheme } from '@/theme';

/** The unit weights are shown in, and the weight below which a commodity counts as low. */
export function SettingsSheet({ levels, onClose }: { levels: CommodityLevel[]; onClose: () => void }) {
  const theme = useTheme();
  const { unit, weight } = useUnits();
  const saved = useInventoryPrefs((state) => state.reorderLevels);
  const setWeightUnit = useInventoryPrefs((state) => state.setWeightUnit);
  const setReorderLevels = useInventoryPrefs((state) => state.setReorderLevels);
  const [draft, setDraft] = useState<Record<string, number | ''>>(saved);
  const [query, setQuery] = useState('');

  const save = () => {
    setReorderLevels(Object.fromEntries(Object.entries(draft).flatMap(([id, kg]) => (kg ? [[id, kg]] : []))));
    toast.success('Reorder levels saved');
    onClose();
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="Inventory settings"
      footer={<Button label="Save reorder levels" size="lg" style={{ flex: 1 }} onPress={save} />}
    >
      <SheetBody>
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="heading" accessibilityRole="header">
            Show weights in
          </Text>
          <Segmented<WeightUnit>
            value={unit}
            onChange={setWeightUnit}
            options={[
              { value: 'kg', label: 'Kilograms' },
              { value: 'quintal', label: 'Quintals' },
              { value: 'mt', label: 'Tonnes' },
            ]}
          />
        </View>
        <View style={{ gap: 2 }}>
          <Text variant="heading" accessibilityRole="header">
            Reorder levels
          </Text>
          <Text variant="caption" tone="muted">
            A commodity with this much available, or less, is marked as low. Leave it empty for no warning. Kept on this
            phone.
          </Text>
        </View>
        {levels.length > 6 && <SearchBar value={query} onChange={setQuery} placeholder="Search commodity…" />}
        {searchItems(levels, query, (level) => [level.name]).map((level) => (
          <Field
            key={level.commodityId}
            label={level.name}
            hint={`In kg. ${weight(level.availableWeight)} available now`}
          >
            <NumberInput
              value={draft[level.commodityId] ?? ''}
              placeholder="No warning"
              onChangeValue={(kg) => setDraft((current) => ({ ...current, [level.commodityId]: kg }))}
            />
          </Field>
        ))}
      </SheetBody>
    </Sheet>
  );
}
