import { create } from "zustand";
import { createJSONStorage, persist } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Persisted, per-user display preferences for the Inventory page.
 *
 * Kept in its own store (rather than page-local state) so a user's choice of
 * weight unit, table density, hidden columns and — most importantly — the
 * per-commodity reorder levels survive reloads and navigation. Reorder levels
 * are business data the operator maintains once and relies on thereafter.
 */

export type WeightUnit = "kg" | "quintal" | "mt";
export type TableDensity = "comfortable" | "compact";

interface InventoryPrefsState {
  weightUnit: WeightUnit;
  density: TableDensity;
  /** Column keys the user has hidden in the Stock Ledger table. */
  hiddenColumns: string[];
  /** commodity_id → minimum available weight (ALWAYS stored in kg). */
  reorderLevels: Record<string, number>;
  pageSize: number;

  setWeightUnit: (u: WeightUnit) => void;
  setDensity: (d: TableDensity) => void;
  toggleColumn: (key: string) => void;
  setHiddenColumns: (keys: string[]) => void;
  setReorderLevel: (commodityId: string, kg: number) => void;
  setReorderLevels: (levels: Record<string, number>) => void;
  setPageSize: (n: number) => void;
}

export const useInventoryPrefs = create<InventoryPrefsState>()(
  persist(
    (set) => ({
      weightUnit: "kg",
      density: "comfortable",
      hiddenColumns: [],
      reorderLevels: {},
      pageSize: 50,

      setWeightUnit: (weightUnit) => set({ weightUnit }),
      setDensity: (density) => set({ density }),
      toggleColumn: (key) =>
        set((s) => ({
          hiddenColumns: s.hiddenColumns.includes(key)
            ? s.hiddenColumns.filter((k) => k !== key)
            : [...s.hiddenColumns, key],
        })),
      setHiddenColumns: (hiddenColumns) => set({ hiddenColumns }),
      setReorderLevel: (commodityId, kg) =>
        set((s) => {
          const next = { ...s.reorderLevels };
          if (!kg || kg <= 0) delete next[commodityId];
          else next[commodityId] = kg;
          return { reorderLevels: next };
        }),
      setReorderLevels: (reorderLevels) => set({ reorderLevels }),
      setPageSize: (pageSize) => set({ pageSize }),
    }),
    { name: 'inventory-prefs-store', storage: createJSONStorage(() => AsyncStorage) }
  )
);
