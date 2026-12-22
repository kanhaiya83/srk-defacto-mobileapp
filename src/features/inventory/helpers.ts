import { originSourceLabel, type StockLedgerEntry, type Lot } from "@/api/operations-api";
import type { Commodity, Company, CompanyGroup, Grade, BagType, BagTypeConfiguration, WarehouseLocation, BagGrade } from "@/api/masters-api";
import type { WeightUnit } from "@/store/inventory-prefs-store";
import { istDayOf } from "@/lib/ist-date";

// ── Lookup Maps ──────────────────────────────────────────────────────────────

export interface LookupMaps {
  commodity: Map<string, string>;
  company: Map<string, string>;
  companyGroup: Map<string, string>;
  grade: Map<string, string>;
  bagType: Map<string, string>;
  bagConfig: Map<string, BagTypeConfiguration>;
  bagGrade: Map<string, string>;
  location: Map<string, string>;
  subLocation: Map<string, Map<string, string>>;
}

export function buildLookupMaps(
  commodities: Commodity[] | undefined,
  companies: Company[] | undefined,
  companyGroups: CompanyGroup[] | undefined,
  grades: Grade[] | undefined,
  bagTypes: BagType[] | undefined,
  bagConfigs: BagTypeConfiguration[] | undefined,
  bagGrades: BagGrade[] | undefined,
  locations: WarehouseLocation[] | undefined
): LookupMaps {
  const commodity = new Map<string, string>();
  (commodities || []).forEach((c) => commodity.set(c._id, c.commodity_name));

  const company = new Map<string, string>();
  (companies || []).forEach((c) => company.set(c._id, c.company_name));

  const companyGroup = new Map<string, string>();
  (companyGroups || []).forEach((c) => companyGroup.set(c._id, c.group_name));

  const grade = new Map<string, string>();
  (grades || []).forEach((g) => grade.set(g._id, g.grade_name));

  const bagType = new Map<string, string>();
  (bagTypes || []).forEach((b) => bagType.set(b._id, b.bag_type_name));

  const bagConfig = new Map<string, BagTypeConfiguration>();
  (bagConfigs || []).forEach((bc) => bagConfig.set(bc._id, bc));

  const bagGrade = new Map<string, string>();
  (bagGrades || []).forEach((bg) => bagGrade.set(bg._id, bg.title));

  const location = new Map<string, string>();
  const subLocation = new Map<string, Map<string, string>>();
  (locations || []).forEach((loc) => {
    location.set(loc._id, loc.location_name);
    const subMap = new Map<string, string>();
    (loc.sub_locations || []).forEach((s) => subMap.set(s.id, s.name));
    subLocation.set(loc._id, subMap);
  });

  return { commodity, company, companyGroup, grade, bagType, bagConfig, bagGrade, location, subLocation };
}

// ── Resolve helpers ──────────────────────────────────────────────────────────

export function resolveId(val: any): string {
  if (!val) return "";
  if (typeof val === "object" && val._id) return String(val._id);
  return String(val);
}

export function resolveName(val: any, map: Map<string, string>, fallbackField?: string): string {
  if (!val) return "—";
  if (typeof val === "object" && val._id) {
    return map.get(String(val._id)) || (fallbackField && val[fallbackField]) || "—";
  }
  return map.get(String(val)) || "—";
}

export function resolveBagLabel(bagTypeId: any, maps: LookupMaps): string {
  const configId = resolveId(bagTypeId);
  const config = maps.bagConfig.get(configId);
  if (!config) return "—";
  const typeName = maps.bagType.get(resolveId(config.bag_type_id)) || "Bag";
  const bgTitle = maps.bagGrade.get(config.bag_grade_id) || "";
  return `${typeName}-${bgTitle ? `${bgTitle}-` : ""}${config.bag_size_kg}kg`;
}

/**
 * Who holds the stock: its company when it has one (inwards, and transfers or
 * opening stock given to a company), otherwise its company group (lot outputs,
 * and anything transferred to the group as a whole).
 */
export function ownerId(e: StockLedgerEntry): string {
  return e.company_id ? resolveId(e.company_id) : resolveId(e.company_group_id);
}

export function ownerLabel(e: StockLedgerEntry, maps: LookupMaps): string {
  return e.company_id
    ? resolveName(e.company_id, maps.company, "company_name")
    : resolveName(e.company_group_id, maps.companyGroup, "group_name");
}

export function resolveLocation(locationId: any, subLocationId: string, maps: LookupMaps): string {
  const locName = resolveName(locationId, maps.location, "location_name");
  const locId = resolveId(locationId);
  const subMap = maps.subLocation.get(locId);
  const subName = subMap?.get(subLocationId) || subLocationId || "";
  return subName ? `${locName} › ${subName}` : locName;
}

// ── Stock Computation ────────────────────────────────────────────────────────

export interface StockBreakdown {
  available_bags: number;
  available_weight: number;
  prelot_bags: number;
  prelot_weight: number;
  preoutward_bags: number;
  preoutward_weight: number;
  consumed_bags: number;
  consumed_weight: number;
  dispatched_bags: number;
  dispatched_weight: number;
  transferred_bags: number;
  transferred_weight: number;
}

export function getStockBreakdown(entry: StockLedgerEntry): StockBreakdown {
  const transferred_bags = entry.transferred_bags || 0;
  const transferred_weight = entry.transferred_weight || 0;
  const available_bags = Math.max(0, entry.original_bags - entry.allocated_bags - entry.outward_allocated_bags - entry.consumed_bags - entry.outward_bags - transferred_bags);
  const available_weight = Math.max(0, entry.original_weight - entry.allocated_weight - entry.outward_allocated_weight - entry.consumed_weight - entry.outward_weight - transferred_weight);
  return {
    available_bags,
    available_weight,
    prelot_bags: entry.allocated_bags,
    prelot_weight: entry.allocated_weight,
    preoutward_bags: entry.outward_allocated_bags,
    preoutward_weight: entry.outward_allocated_weight,
    consumed_bags: entry.consumed_bags,
    consumed_weight: entry.consumed_weight,
    dispatched_bags: entry.outward_bags,
    dispatched_weight: entry.outward_weight,
    transferred_bags,
    transferred_weight,
  };
}

/**
 * The stock an entry accounts for: what it received less what it handed on to
 * other entries by transfer. A transfer leaves the source's original_* as they
 * were and creates a TRANSFER entry holding the same bags again, so summing
 * original_* counts every transferred bag twice; summing this counts it once,
 * on the entry that now holds it. Totals built from it add up across any
 * grouping (company, location, commodity, …).
 */
export function netStock(e: StockLedgerEntry): { bags: number; weight: number; value: number } {
  const transferredWeight = e.transferred_weight || 0;
  return {
    bags: e.original_bags - (e.transferred_bags || 0),
    weight: e.original_weight - transferredWeight,
    value: (e.original_amount || 0) - transferredWeight * (e.rate_per_kg || 0),
  };
}

// ── Aggregation ──────────────────────────────────────────────────────────────

export interface StockTotals {
  /** Net of transfers — see netStock(). The transferred_* totals are not part of it. */
  total_bags: number;
  total_weight: number;
  total_value: number;
  available_bags: number;
  available_weight: number;
  available_value: number;
  prelot_bags: number;
  prelot_weight: number;
  prelot_value: number;
  preoutward_bags: number;
  preoutward_weight: number;
  preoutward_value: number;
  consumed_bags: number;
  consumed_weight: number;
  consumed_value: number;
  dispatched_bags: number;
  dispatched_weight: number;
  dispatched_value: number;
  transferred_bags: number;
  transferred_weight: number;
  transferred_value: number;
}

export function computeTotals(entries: StockLedgerEntry[]): StockTotals {
  const totals: StockTotals = {
    total_bags: 0, total_weight: 0, total_value: 0,
    available_bags: 0, available_weight: 0, available_value: 0,
    prelot_bags: 0, prelot_weight: 0, prelot_value: 0,
    preoutward_bags: 0, preoutward_weight: 0, preoutward_value: 0,
    consumed_bags: 0, consumed_weight: 0, consumed_value: 0,
    dispatched_bags: 0, dispatched_weight: 0, dispatched_value: 0,
    transferred_bags: 0, transferred_weight: 0, transferred_value: 0,
  };
  for (const e of entries) {
    const bd = getStockBreakdown(e);
    const rate = e.rate_per_kg || 0;
    const net = netStock(e);
    totals.total_bags += net.bags;
    totals.total_weight += net.weight;
    totals.total_value += net.value;
    totals.available_bags += bd.available_bags;
    totals.available_weight += bd.available_weight;
    totals.available_value += bd.available_weight * rate;
    totals.prelot_bags += bd.prelot_bags;
    totals.prelot_weight += bd.prelot_weight;
    totals.prelot_value += bd.prelot_weight * rate;
    totals.preoutward_bags += bd.preoutward_bags;
    totals.preoutward_weight += bd.preoutward_weight;
    totals.preoutward_value += bd.preoutward_weight * rate;
    totals.consumed_bags += bd.consumed_bags;
    totals.consumed_weight += bd.consumed_weight;
    totals.consumed_value += bd.consumed_weight * rate;
    totals.dispatched_bags += bd.dispatched_bags;
    totals.dispatched_weight += bd.dispatched_weight;
    totals.dispatched_value += bd.dispatched_weight * rate;
    totals.transferred_bags += bd.transferred_bags;
    totals.transferred_weight += bd.transferred_weight;
    totals.transferred_value += bd.transferred_weight * rate;
  }
  return totals;
}

// ── Formatting ───────────────────────────────────────────────────────────────

export const fmt = (n: number, decimals = 2) => Number(n || 0).toFixed(decimals);
export const fmtInt = (n: number) => Number(n || 0).toLocaleString("en-IN");
export const fmtCurrency = (n: number) => "₹" + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Signed formatter: "+1.20" / "-3.40" / "0.00"
export const fmtSigned = (n: number, decimals = 2) => {
  const v = Number(n || 0);
  const sign = v > 0 ? "+" : v < 0 ? "-" : "";
  return sign + Math.abs(v).toFixed(decimals);
};

// ── Weight Units ─────────────────────────────────────────────────────────────
// All weights are STORED and computed in kg. These helpers convert to the unit
// the user has chosen for display (kg / quintal / metric tonne) at the edge only.

const UNIT_FACTOR: Record<WeightUnit, number> = { kg: 1, quintal: 100, mt: 1000 };
const UNIT_SUFFIX: Record<WeightUnit, string> = { kg: "kg", quintal: "qtl", mt: "MT" };
// More precision for larger units so small quantities don't round to zero.
const UNIT_DECIMALS: Record<WeightUnit, number> = { kg: 1, quintal: 2, mt: 3 };

export const weightUnitSuffix = (unit: WeightUnit) => UNIT_SUFFIX[unit];

/** Convert a kg value to the display unit (numeric). */
export const convertWeight = (kg: number, unit: WeightUnit) => Number(kg || 0) / UNIT_FACTOR[unit];

/** Number only, in the display unit — for cells whose header already carries the unit. */
export const fmtWeightNum = (kg: number, unit: WeightUnit, decimals?: number) =>
  convertWeight(kg, unit).toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals ?? UNIT_DECIMALS[unit],
  });

/** Number + unit suffix, e.g. "12.35 qtl". */
export const fmtWeight = (kg: number, unit: WeightUnit, decimals?: number) =>
  `${fmtWeightNum(kg, unit, decimals)} ${UNIT_SUFFIX[unit]}`;

// ── Stock Ageing ─────────────────────────────────────────────────────────────

export type AgeBucketKey = "0-30" | "31-60" | "61-90" | "90+";
export type AgeBucketFilter = "ALL" | AgeBucketKey;

export const AGE_BUCKETS: { key: AgeBucketKey; label: string; max: number }[] = [
  { key: "0-30", label: "0–30 days", max: 30 },
  { key: "31-60", label: "31–60 days", max: 60 },
  { key: "61-90", label: "61–90 days", max: 90 },
  { key: "90+", label: "90+ days", max: Infinity },
];

/** When the goods entered stock — for transferred entries, the date of the stock they came from. */
const stockSince = (entry: StockLedgerEntry) => entry.stock_since || entry.createdAt;

/** Whole days since the goods entered stock, or null when there's no timestamp. */
export function getEntryAgeDays(entry: StockLedgerEntry): number | null {
  const since = stockSince(entry);
  if (!since) return null;
  const created = new Date(since).getTime();
  if (Number.isNaN(created)) return null;
  return Math.max(0, Math.floor((Date.now() - created) / 86_400_000));
}

export function getAgeBucketKey(days: number | null): AgeBucketKey | null {
  if (days === null) return null;
  for (const b of AGE_BUCKETS) if (days <= b.max) return b.key;
  return "90+";
}

/** Value (₹) of the still-available portion of an entry, at its own rate/kg. */
export function availableValue(entry: StockLedgerEntry): number {
  return getStockBreakdown(entry).available_weight * (entry.rate_per_kg || 0);
}

// ── Filter/Sort Types ────────────────────────────────────────────────────────

export type SourceFilter = "ALL" | "INWARD" | "LOT_OUTPUT" | "TRANSFER" | "INITIAL_STOCK";
export type StatusFilter = "ALL" | "AVAILABLE" | "PRELOT" | "PREOUTWARD" | "CONSUMED" | "DISPATCHED" | "TRANSFERRED";

/**
 * What each summary card counts, by the card filter it applies. Picking a card
 * lists every entry holding some stock in that state; the card's figure is
 * that state's share of those entries, not their full size.
 */
export const STATUS_FIGURES: Record<Exclude<StatusFilter, "ALL">, { label: string; bags: keyof StockTotals; weight: keyof StockTotals; value: keyof StockTotals }> = {
  AVAILABLE: { label: "Available", bags: "available_bags", weight: "available_weight", value: "available_value" },
  PRELOT: { label: "Pre-Lot Allocated", bags: "prelot_bags", weight: "prelot_weight", value: "prelot_value" },
  PREOUTWARD: { label: "Pre-Outward Allocated", bags: "preoutward_bags", weight: "preoutward_weight", value: "preoutward_value" },
  CONSUMED: { label: "Consumed", bags: "consumed_bags", weight: "consumed_weight", value: "consumed_value" },
  DISPATCHED: { label: "Dispatched", bags: "dispatched_bags", weight: "dispatched_weight", value: "dispatched_value" },
  TRANSFERRED: { label: "Transferred Out", bags: "transferred_bags", weight: "transferred_weight", value: "transferred_value" },
};
export type SortField =
  | "entry_no"
  | "source"
  | "commodity"
  | "grade"
  | "company"
  | "location"
  | "bag_type"
  | "createdAt"
  | "updatedAt"
  | "age"
  | "original_bags"
  | "original_weight"
  | "rate"
  | "value"
  | "available_bags"
  | "available_weight"
  | "available_value"
  | "usage";
export type SortDir = "asc" | "desc";

export interface FilterState {
  source: SourceFilter;
  status: StatusFilter;
  commodity: string[];
  company: string[];
  grade: string[];
  location: string[];
  subLocation: string[];
  bagType: string[];
  /** Supplier (bill party) of inward stock. Picking one keeps inward stock only. */
  supplier: string[];
  ageBucket: AgeBucketFilter;
  search: string;
  /** When false (default), rows with nothing left available are hidden. */
  showEmpty: boolean;
  /** When true, keep only rows whose commodity is at/below its reorder level. */
  lowStock: boolean;
}

export const defaultFilters: FilterState = {
  source: "ALL",
  status: "ALL",
  commodity: [],
  company: [],
  grade: [],
  location: [],
  subLocation: [],
  bagType: [],
  supplier: [],
  ageBucket: "ALL",
  search: "",
  showEmpty: false,
  lowStock: false,
};

/**
 * The filters the summary cards are worked out under: every filter on the
 * page except the card picked (status) and the hide-used-up-rows default.
 * Clicking a card then narrows only the table, and fully used rows still
 * count towards Consumed / Dispatched / Transferred.
 */
export function summaryCardFilters(filters: FilterState): FilterState {
  return { ...filters, status: "ALL", showEmpty: true };
}

export function applyFilters(
  entries: StockLedgerEntry[],
  filters: FilterState,
  maps: LookupMaps,
  /** commodity_ids currently at/below their reorder level — required for the low-stock filter. */
  lowStockCommodityIds?: Set<string>,
  /** IST days (both included) the entry must have been created in; null for any. */
  createdRange?: { from: string; to: string } | null
): StockLedgerEntry[] {

  return entries.filter((e) => {
    if (filters.source !== "ALL" && e.source_type !== filters.source) return false;

    // Hide fully-drawn-down rows unless asked for. Skipped when the user has
    // explicitly drilled into a spent bucket (Consumed / Dispatched / …),
    // since those rows are empty by definition and hiding them would leave
    // the drill-down blank.
    if (!filters.showEmpty && (filters.status === "ALL" || filters.status === "AVAILABLE")) {
      const bd = getStockBreakdown(e);
      if (bd.available_bags <= 0 && bd.available_weight <= 0) return false;
    }

    if (filters.status !== "ALL") {
      const bd = getStockBreakdown(e);
      switch (filters.status) {
        case "AVAILABLE": if (bd.available_bags <= 0) return false; break;
        case "PRELOT": if (bd.prelot_bags <= 0) return false; break;
        case "PREOUTWARD": if (bd.preoutward_bags <= 0) return false; break;
        case "CONSUMED": if (bd.consumed_bags <= 0) return false; break;
        case "DISPATCHED": if (bd.dispatched_bags <= 0) return false; break;
        case "TRANSFERRED": if (bd.transferred_bags <= 0) return false; break;
      }
    }

    if (filters.commodity.length > 0 && !filters.commodity.includes(resolveId(e.commodity_id))) return false;
    if (filters.company.length > 0 && !filters.company.includes(ownerId(e)) && !filters.company.includes(resolveId(e.company_group_id))) return false;
    if (filters.grade.length > 0 && !filters.grade.includes(resolveId(e.grade_id))) return false;
    if (filters.location.length > 0 && !filters.location.includes(resolveId(e.location_id))) return false;
    if (filters.subLocation.length > 0 && !filters.subLocation.includes(e.sub_location_id ?? "")) return false;
    // Only inward stock has a supplier; lot output, transfers and opening stock drop out.
    if (filters.supplier.length > 0 && !(e.supplier_ids ?? []).some((v) => filters.supplier.includes(v))) return false;

    // Bag type / size — bag_type_id points at a BagTypeConfiguration.
    if (filters.bagType.length > 0 && !filters.bagType.includes(resolveId(e.bag_type_id))) return false;

    // Ageing bucket (based on createdAt). Entries with no timestamp are excluded
    // from any specific bucket.
    if (filters.ageBucket !== "ALL") {
      const bucket = getAgeBucketKey(getEntryAgeDays(e));
      if (bucket !== filters.ageBucket) return false;
    }

    // Created-date range, by IST calendar day (same rule as the server's lists).
    if (createdRange) {
      const day = istDayOf(e.createdAt);
      if (!day || day < createdRange.from || day > createdRange.to) return false;
    }

    // Low-stock: keep only entries whose commodity is at/below its reorder level.
    if (filters.lowStock) {
      if (!lowStockCommodityIds || !lowStockCommodityIds.has(resolveId(e.commodity_id))) return false;
    }

    if (filters.search) {
      const q = filters.search.toLowerCase();
      const haystack = [
        e.entry_no,
        e.lot_ref ? `lot ${e.lot_ref}` : "",
        resolveName(e.commodity_id, maps.commodity, "commodity_name"),
        resolveName(e.grade_id, maps.grade, "grade_name"),
        ownerLabel(e, maps),
        resolveLocation(e.location_id, e.sub_location_id, maps),
        resolveBagLabel(e.bag_type_id, maps),
      ].join(" ").toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export const stockSourceLabel = (e: StockLedgerEntry) => {
  const kind =
    e.source_type === "INWARD" ? "Inward"
      : e.source_type === "TRANSFER" ? "Transfer"
      : e.source_type === "INITIAL_STOCK" ? "Initial Stock"
      : "Lot Output";
  const origin =
    e.source_type === "TRANSFER" || e.source_type === "INITIAL_STOCK"
      ? originSourceLabel(e.origin_source)
      : "";
  return origin ? `${kind} · ${origin}` : kind;
};

/** Fraction of the entry's bags no longer available (0–1). */
const usageFraction = (e: StockLedgerEntry) => {
  const total = e.original_bags || 1;
  return (total - getStockBreakdown(e).available_bags) / total;
};

/**
 * `maps` is needed for the name columns (commodity/grade/company/location),
 * which sort by the resolved label the row actually shows.
 */
export function sortEntries(
  entries: StockLedgerEntry[],
  field: SortField,
  dir: SortDir,
  maps?: LookupMaps
): StockLedgerEntry[] {
  const sorted = [...entries];
  const mult = dir === "asc" ? 1 : -1;
  const byText = (a: string, b: string) => mult * a.localeCompare(b, undefined, { numeric: true });
  const companyLabel = (e: StockLedgerEntry) => (maps ? ownerLabel(e, maps) : "");

  sorted.sort((a, b) => {
    switch (field) {
      case "entry_no": return byText(a.entry_no, b.entry_no);
      case "source": return byText(stockSourceLabel(a), stockSourceLabel(b));
      case "commodity": return maps ? byText(resolveName(a.commodity_id, maps.commodity, "commodity_name"), resolveName(b.commodity_id, maps.commodity, "commodity_name")) : 0;
      case "grade": return maps ? byText(resolveName(a.grade_id, maps.grade, "grade_name"), resolveName(b.grade_id, maps.grade, "grade_name")) : 0;
      case "company": return maps ? byText(companyLabel(a), companyLabel(b)) : 0;
      case "location": return maps ? byText(resolveLocation(a.location_id, a.sub_location_id, maps), resolveLocation(b.location_id, b.sub_location_id, maps)) : 0;
      case "bag_type": return maps ? byText(resolveBagLabel(a.bag_type_id, maps), resolveBagLabel(b.bag_type_id, maps)) : 0;
      case "createdAt": return mult * (new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());
      case "updatedAt": return mult * (new Date(a.updatedAt || 0).getTime() - new Date(b.updatedAt || 0).getTime());
      // Older stock = larger age, so the date ordering is inverted.
      case "age": return -mult * (new Date(stockSince(a) || 0).getTime() - new Date(stockSince(b) || 0).getTime());
      case "original_bags": return mult * (a.original_bags - b.original_bags);
      case "original_weight": return mult * (a.original_weight - b.original_weight);
      case "rate": return mult * ((a.rate_per_kg || 0) - (b.rate_per_kg || 0));
      case "value": return mult * (a.original_amount - b.original_amount);
      case "available_bags": return mult * (getStockBreakdown(a).available_bags - getStockBreakdown(b).available_bags);
      case "available_weight": return mult * (getStockBreakdown(a).available_weight - getStockBreakdown(b).available_weight);
      case "available_value": return mult * (availableValue(a) - availableValue(b));
      case "usage": return mult * (usageFraction(a) - usageFraction(b));
      default: return 0;
    }
  });
  return sorted;
}

// ── Chart Aggregation ────────────────────────────────────────────────────────

export interface ChartGroupRow {
  name: string;
  availableBags: number;
  allocatedBags: number;
  consumedBags: number;
  dispatchedBags: number;
  totalBags: number;
  availableWeight: number;
  totalWeight: number;
  totalValue: number;
}

export function aggregateForCharts(
  entries: StockLedgerEntry[],
  getKey: (e: StockLedgerEntry) => string,
  getName: (e: StockLedgerEntry) => string
): ChartGroupRow[] {
  const map = new Map<string, ChartGroupRow>();
  for (const e of entries) {
    const key = getKey(e);
    const bd = getStockBreakdown(e);
    if (!map.has(key)) {
      map.set(key, {
        name: getName(e),
        availableBags: 0,
        allocatedBags: 0,
        consumedBags: 0,
        dispatchedBags: 0,
        totalBags: 0,
        availableWeight: 0,
        totalWeight: 0,
        totalValue: 0,
      });
    }
    const row = map.get(key)!;
    const net = netStock(e);
    row.availableBags += bd.available_bags;
    row.allocatedBags += bd.prelot_bags + bd.preoutward_bags;
    row.consumedBags += bd.consumed_bags;
    row.dispatchedBags += bd.dispatched_bags;
    row.totalBags += net.bags;
    row.availableWeight += bd.available_weight;
    row.totalWeight += net.weight;
    row.totalValue += net.value;
  }
  return Array.from(map.values()).sort((a, b) => b.totalBags - a.totalBags);
}

// ── Reorder / Low-Stock ──────────────────────────────────────────────────────

export interface CommodityLevel {
  commodityId: string;
  name: string;
  availableBags: number;
  availableWeight: number;
  reorderLevel: number; // kg
  shortfall: number;    // kg below reorder level (>0 when low)
}

/**
 * Available bags/weight per commodity across the given entries, joined with the
 * user's configured reorder levels. Sorted worst-shortfall first so the low ones
 * surface at the top.
 */
export function computeCommodityLevels(
  entries: StockLedgerEntry[],
  maps: LookupMaps,
  reorderLevels: Record<string, number>
): CommodityLevel[] {
  const agg = new Map<string, { bags: number; weight: number; name: string }>();
  for (const e of entries) {
    const id = resolveId(e.commodity_id);
    if (!id) continue;
    const bd = getStockBreakdown(e);
    const cur = agg.get(id) || { bags: 0, weight: 0, name: resolveName(e.commodity_id, maps.commodity, "commodity_name") };
    cur.bags += bd.available_bags;
    cur.weight += bd.available_weight;
    agg.set(id, cur);
  }
  const rows: CommodityLevel[] = [];
  for (const [commodityId, v] of agg) {
    const reorderLevel = reorderLevels[commodityId] || 0;
    rows.push({
      commodityId,
      name: v.name,
      availableBags: v.bags,
      availableWeight: v.weight,
      reorderLevel,
      shortfall: reorderLevel > 0 ? Math.max(0, reorderLevel - v.weight) : 0,
    });
  }
  return rows.sort((a, b) => b.shortfall - a.shortfall);
}

/** commodity_ids at/below their (configured, >0) reorder level. */
export function lowStockCommodityIdSet(levels: CommodityLevel[]): Set<string> {
  return new Set(levels.filter((l) => l.reorderLevel > 0 && l.availableWeight <= l.reorderLevel).map((l) => l.commodityId));
}

// ── Data Quality ─────────────────────────────────────────────────────────────

export interface EntryAnomaly {
  entry: StockLedgerEntry;
  issues: string[];
}

/**
 * Surface entries whose numbers look wrong, so they can be fixed before they
 * distort valuation. getStockBreakdown() clamps available to >= 0, which hides
 * over-allocation — this checks the raw figures instead.
 */
export function findAnomalies(entries: StockLedgerEntry[]): EntryAnomaly[] {
  const out: EntryAnomaly[] = [];
  for (const e of entries) {
    const issues: string[] = [];
    const usedBags = e.allocated_bags + e.outward_allocated_bags + e.consumed_bags + e.outward_bags + (e.transferred_bags || 0);
    const usedWeight = e.allocated_weight + e.outward_allocated_weight + e.consumed_weight + e.outward_weight + (e.transferred_weight || 0);
    if (usedBags > e.original_bags + 0.001) issues.push("Over-allocated bags (used > original)");
    if (usedWeight > e.original_weight + 0.01) issues.push("Over-allocated weight (used > original)");
    const availableBags = e.original_bags - usedBags;
    const availableWeight = e.original_weight - usedWeight;
    if (availableBags === 0 && availableWeight > 0.01) issues.push(`${fmt(availableWeight, 3)} kg left with no bags`);
    if (availableBags > 0 && availableWeight <= 0.01 && e.original_weight > 0.01) issues.push("Bags left with no weight");
    if (!e.sub_location_id) issues.push("No sub-location assigned");
    if (!e.rate_per_kg || e.rate_per_kg <= 0) issues.push("Missing / zero rate");
    if (issues.length) out.push({ entry: e, issues });
  }
  return out;
}

// ── Lot Metrics (Shortage / In-Process) ──────────────────────────────────────

export interface LotMetricRow {
  lot: Lot;
  isComplete: boolean;
  commodityId: string;
  companyGroupId: string; // derived from the lot's LOT_OUTPUT ledger entries
  inputWeight: number;    // sum of inputs.consumed_weight
  outputWeight: number;   // sum of outputs.total_weight
  inputBags: number;
  outputBags: number;
  shortage: number;       // outputWeight - inputWeight  (signed; negative = output lighter)
  inProcess: number;      // inputWeight - outputWeight  (= -shortage)
}

/**
 * Build one metric row per lot, reused by the By-Lot view and Analytics.
 * `companyGroupId` is resolved from the lot's LOT_OUTPUT stock-ledger entries.
 */
export function buildLotMetricRows(lots: Lot[], stockLedger: StockLedgerEntry[]): LotMetricRow[] {
  // Map lot_id → company_group_id from LOT_OUTPUT entries
  const groupByLot = new Map<string, string>();
  for (const entry of stockLedger) {
    if (entry.source_type !== "LOT_OUTPUT" || !entry.lot_id) continue;
    const lotId = resolveId(entry.lot_id);
    if (!groupByLot.has(lotId)) groupByLot.set(lotId, resolveId(entry.company_group_id));
  }

  const rows: LotMetricRow[] = [];
  for (const lot of lots) {
    const inputs = lot.inputs || [];
    const outputs = lot.outputs || [];
    if (inputs.length === 0 && outputs.length === 0) continue;

    const inputWeight = inputs.reduce((s, i) => s + (Number(i.consumed_weight) || 0), 0);
    const outputWeight = outputs.reduce((s, o) => s + (Number(o.total_weight) || 0), 0);
    const inputBags = inputs.reduce((s, i) => s + (Number(i.bags_consumed) || 0), 0);
    const outputBags = outputs.reduce((s, o) => s + (Number(o.bags) || 0), 0);
    const shortage = outputWeight - inputWeight;

    rows.push({
      lot,
      isComplete: !!lot.is_complete,
      commodityId: resolveId(lot.commodity_id),
      companyGroupId: groupByLot.get(lot._id) || "",
      inputWeight,
      outputWeight,
      inputBags,
      outputBags,
      shortage,
      inProcess: -shortage,
    });
  }
  return rows;
}
