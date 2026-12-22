/**
 * Calendar days in Indian Standard Time.
 *
 * The business runs on IST, so "today", "15 Nov" and every date filter mean
 * the IST calendar day — whatever time zone the browser or computer is set to.
 * Days travel as `YYYY-MM-DD` strings; arithmetic on them is done in UTC so it
 * never depends on the local zone.
 *
 * Never derive a day with `new Date().toISOString().slice(0, 10)`: that is the
 * UTC day, which is still yesterday between 00:00 and 05:30 IST.
 */

/** A calendar day, `YYYY-MM-DD`. */
export type Day = string;

export const IST_TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const parts = (day: Day) => {
  const m = DAY_PATTERN.exec(day);
  if (!m) throw new Error(`Not a calendar day: ${day}`);
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
};

const fromUtcMs = (ms: number): Day => new Date(ms).toISOString().slice(0, 10);
const utcMs = (day: Day) => {
  const { y, m, d } = parts(day);
  return Date.UTC(y, m - 1, d);
};

/** True for a real `YYYY-MM-DD` day (not 30 Feb, not month 13). */
export function isDay(value: unknown): value is Day {
  if (typeof value !== "string" || !DAY_PATTERN.test(value)) return false;
  const { y, m, d } = parts(value);
  const back = new Date(Date.UTC(y, m - 1, d));
  return back.getUTCFullYear() === y && back.getUTCMonth() === m - 1 && back.getUTCDate() === d;
}

/**
 * The IST day a stored date falls on, or "" when there is none.
 *
 * A bare `YYYY-MM-DD` is already a day and comes back unchanged. A timestamp —
 * including a day picked in a form, which the API stores as 00:00 UTC (05:30
 * IST the same day) — is placed on its IST day.
 */
export function istDayOf(value: string | number | Date | null | undefined): Day | "" {
  if (value === null || value === undefined || value === "") return "";
  if (typeof value === "string" && DAY_PATTERN.test(value)) return isDay(value) ? value : "";
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (Number.isNaN(ms)) return "";
  return fromUtcMs(ms + IST_OFFSET_MS);
}

/** Today's IST day. */
export function todayIST(now: number = Date.now()): Day {
  return fromUtcMs(now + IST_OFFSET_MS);
}

/** Milliseconds until the next 00:00 IST. */
export function msUntilNextISTMidnight(now: number = Date.now()): number {
  const sinceMidnight = (now + IST_OFFSET_MS) % DAY_MS;
  return DAY_MS - sinceMidnight;
}

export function addDays(day: Day, n: number): Day {
  return fromUtcMs(utcMs(day) + n * DAY_MS);
}

export function startOfMonth(day: Day): Day {
  const { y, m } = parts(day);
  return fromUtcMs(Date.UTC(y, m - 1, 1));
}

export function endOfMonth(day: Day): Day {
  const { y, m } = parts(day);
  return fromUtcMs(Date.UTC(y, m, 0));
}

/** The same day-of-month `n` months away, clamped (31 Mar − 1 month = 28/29 Feb). */
export function addMonths(day: Day, n: number): Day {
  const { y, m, d } = parts(day);
  const lastOfTarget = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return fromUtcMs(Date.UTC(y, m - 1 + n, Math.min(d, lastOfTarget)));
}

/** 1 April that starts the Indian financial year `day` falls in. */
export function financialYearStart(day: Day): Day {
  const { y, m } = parts(day);
  return fromUtcMs(Date.UTC(m >= 4 ? y : y - 1, 3, 1));
}

/** Days from `from` to `to`, counting both. */
export function daysInclusive(from: Day, to: Day): number {
  return Math.round((utcMs(to) - utcMs(from)) / DAY_MS) + 1;
}

/** True when stored date `a` falls on an earlier IST day than `b`. Either may be missing. */
export function isDayBefore(a: string | Date | null | undefined, b: string | Date | null | undefined): boolean {
  const da = istDayOf(a);
  const db = istDayOf(b);
  return Boolean(da && db && da < db);
}

// ------------------------------------------------------------------ display

const dayFormatter = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dayMonthFormatter = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
const numericDayFormatter = new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "UTC" });

/** "15 Nov 2026". */
export function formatDay(day: Day): string {
  return dayFormatter.format(utcMs(day));
}

/** "15 Nov". */
export function formatDayShort(day: Day): string {
  return dayMonthFormatter.format(utcMs(day));
}

/**
 * A stored date as its IST day, "15/11/2026" — what the tables show. Pinned to
 * IST so a computer set to another zone shows the same day the filters use.
 */
export function fmtISTDate(value: string | number | Date | null | undefined, fallback = "—"): string {
  const day = istDayOf(value);
  return day ? numericDayFormatter.format(utcMs(day)) : fallback;
}

/** A stored date as "15 Nov 2026" on its IST day. */
export function fmtISTDay(value: string | number | Date | null | undefined, fallback = "—"): string {
  const day = istDayOf(value);
  return day ? formatDay(day) : fallback;
}

/**
 * A short label for a range: "1 – 15 Nov 2026", "28 Oct – 3 Nov 2026",
 * "28 Dec 2025 – 3 Jan 2026", or one day "15 Nov 2026".
 */
export function formatRange(from: Day, to: Day): string {
  if (from === to) return formatDay(from);
  const a = parts(from);
  const b = parts(to);
  if (a.y !== b.y) return `${formatDay(from)} – ${formatDay(to)}`;
  if (a.m !== b.m) return `${formatDayShort(from)} – ${formatDay(to)}`;
  return `${a.d} – ${formatDay(to)}`;
}

// ------------------------------------------------------ calendar widgets

/**
 * Calendar widgets work with local `Date` objects. These move a day in and out
 * of one by its year / month / day fields only, so no zone is involved.
 */
export function dayToLocalDate(day: Day): Date {
  const { y, m, d } = parts(day);
  return new Date(y, m - 1, d);
}

export function localDateToDay(date: Date): Day {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// ------------------------------------------------------- typed day input

/** A day as typed and shown in date boxes: "25/11/2026". */
export function formatDayInput(day: Day | "" | null | undefined): string {
  if (!day || !isDay(day)) return "";
  const { y, m, d } = parts(day);
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

/**
 * Formats digits as they are typed into "dd/mm/yyyy", adding the slashes:
 * "2511" → "25/11", "25112026" → "25/11/2026". Anything but digits is dropped.
 */
export function maskDayInput(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * The day a person typed, or null when it isn't a whole real date yet.
 * Reads "25/11/2026", "25-11-2026", "25.11.2026", "25112026" and a pasted
 * ISO "2026-11-25". Day comes first: this is never read as month/day.
 */
export function parseDayInput(text: string): Day | null {
  const t = text.trim();
  if (DAY_PATTERN.test(t)) return isDay(t) ? t : null;
  const m = /^(\d{1,2})[/.\-\s](\d{1,2})[/.\-\s](\d{4})$/.exec(t) ?? /^(\d{2})(\d{2})(\d{4})$/.exec(t);
  if (!m) return null;
  const day = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return isDay(day) ? day : null;
}
