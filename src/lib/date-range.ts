import {
  addDays,
  addMonths,
  daysInclusive,
  endOfMonth,
  financialYearStart,
  formatRange,
  isDay,
  startOfMonth,
  type Day,
} from "./ist-date";

/**
 * Date-range filters for lists: quick picks, custom ranges, and how they are
 * written to the URL and sent to the API. Pure functions — the React state
 * lives in `useDateRangeFilter`.
 */

export type PresetKey =
  | "today"
  | "yesterday"
  | "last7"
  | "last30"
  | "last90"
  | "thisMonth"
  | "lastMonth"
  | "thisFY"
  | "lastFY";

export interface Preset {
  key: PresetKey;
  label: string;
}

/** In the order they are offered. Every range ends today or earlier. */
export const PRESETS: Preset[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last7", label: "Last 7 days" },
  { key: "last30", label: "Last 30 days" },
  { key: "last90", label: "Last 90 days" },
  { key: "thisMonth", label: "This month" },
  { key: "lastMonth", label: "Last month" },
  { key: "thisFY", label: "This financial year" },
  { key: "lastFY", label: "Last financial year" },
];

const PRESET_KEYS = new Set<string>(PRESETS.map((p) => p.key));
export const isPresetKey = (v: unknown): v is PresetKey => typeof v === "string" && PRESET_KEYS.has(v);
export const presetLabel = (key: PresetKey) => PRESETS.find((p) => p.key === key)!.label;

export interface DayRange {
  from: Day;
  to: Day;
}

/**
 * The days a quick pick covers, as of `today` (an IST day). "Last N days"
 * includes today: last 7 days on 23 Nov is 17–23 Nov.
 */
export function resolvePreset(key: PresetKey, today: Day): DayRange {
  switch (key) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const y = addDays(today, -1);
      return { from: y, to: y };
    }
    case "last7":
      return { from: addDays(today, -6), to: today };
    case "last30":
      return { from: addDays(today, -29), to: today };
    case "last90":
      return { from: addDays(today, -89), to: today };
    case "thisMonth":
      return { from: startOfMonth(today), to: today };
    case "lastMonth": {
      const prev = addMonths(startOfMonth(today), -1);
      return { from: prev, to: endOfMonth(prev) };
    }
    case "thisFY":
      return { from: financialYearStart(today), to: today };
    case "lastFY": {
      const start = financialYearStart(today);
      return { from: addMonths(start, -12), to: addDays(start, -1) };
    }
  }
}

/** What the person chose. `field` is the list's own date field or "createdAt". */
export type RangeChoice =
  | { kind: "all" }
  | { kind: "preset"; preset: PresetKey }
  | { kind: "custom"; from: Day; to: Day };

export interface DateRangeState {
  choice: RangeChoice;
  /** Which date to filter on; null means the list's default. */
  field: string | null;
}

export const ALL_DATES: DateRangeState = { choice: { kind: "all" }, field: null };

/** Resolves a choice to concrete days, or null for "all dates". */
export function resolveChoice(choice: RangeChoice, today: Day): DayRange | null {
  if (choice.kind === "all") return null;
  if (choice.kind === "preset") return resolvePreset(choice.preset, today);
  return { from: choice.from, to: choice.to };
}

/** Orders a typed or clicked range so `from` is never after `to`. */
export function normaliseRange(a: Day, b: Day): DayRange {
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/** "Last 7 days", "1 – 15 Nov 2026". */
export function choiceLabel(choice: RangeChoice): string {
  if (choice.kind === "all") return "All dates";
  if (choice.kind === "preset") return presetLabel(choice.preset);
  return formatRange(choice.from, choice.to);
}

export function rangeSummary(range: DayRange): string {
  const n = daysInclusive(range.from, range.to);
  return `${formatRange(range.from, range.to)} · ${n} ${n === 1 ? "day" : "days"}`;
}

// ------------------------------------------------------------------ URL

/** URL parameters the filter owns. Other parameters on the page are left alone. */
export const URL_KEYS = ["range", "from", "to", "by"] as const;

/**
 * Reads the filter from URL parameters. Anything malformed reads as "all
 * dates" rather than failing, so a hand-edited link still opens the page.
 * Returns null when the URL says nothing about dates.
 */
export function stateFromParams(params: URLSearchParams): DateRangeState | null {
  if (!URL_KEYS.some((k) => params.has(k))) return null;
  const by = params.get("by");
  const field = by && /^[A-Za-z_]{1,40}$/.test(by) ? by : null;
  const range = params.get("range");
  if (isPresetKey(range)) return { choice: { kind: "preset", preset: range }, field };
  const from = params.get("from");
  const to = params.get("to");
  if (isDay(from) && isDay(to)) return { choice: { kind: "custom", ...normaliseRange(from, to) }, field };
  return { choice: { kind: "all" }, field };
}

/** Writes the filter into a copy of `params`, keeping every other parameter. */
export function writeParams(params: URLSearchParams, state: DateRangeState): URLSearchParams {
  const next = new URLSearchParams(params);
  for (const k of URL_KEYS) next.delete(k);
  if (state.choice.kind === "preset") next.set("range", state.choice.preset);
  if (state.choice.kind === "custom") {
    next.set("from", state.choice.from);
    next.set("to", state.choice.to);
  }
  if (state.choice.kind !== "all" && state.field) next.set("by", state.field);
  return next;
}

export function sameState(a: DateRangeState, b: DateRangeState): boolean {
  if (a.field !== b.field) return false;
  const x = a.choice;
  const y = b.choice;
  if (x.kind !== y.kind) return false;
  if (x.kind === "preset" && y.kind === "preset") return x.preset === y.preset;
  if (x.kind === "custom" && y.kind === "custom") return x.from === y.from && x.to === y.to;
  return true;
}

// ------------------------------------------------------------------ API

/** Query parameters a list endpoint takes (see the server's utils/istDateRange.ts). */
export interface DateRangeQuery {
  from: Day;
  to: Day;
  date_field: string;
}

export function toQueryString(range: DateRangeQuery | null | undefined): string {
  if (!range) return "";
  return new URLSearchParams({ from: range.from, to: range.to, date_field: range.date_field }).toString();
}
