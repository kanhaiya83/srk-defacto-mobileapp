import { fmtWeight } from './helpers';
import { useInventoryPrefs } from '@/store/inventory-prefs-store';

/** Weights in the unit chosen for the inventory: kg, quintal or tonne. */
export function useUnits() {
  const unit = useInventoryPrefs((state) => state.weightUnit);
  return { unit, weight: (kg: number) => fmtWeight(kg, unit) };
}
