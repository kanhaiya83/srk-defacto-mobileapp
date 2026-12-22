import { financialYearOfDay, fyLabel, fyRange } from "@/api/inventory-reports-api";
import { todayIST } from "@/lib/ist-date";

/** "fy:2026", "all" or "custom". */
export type PeriodKey = string;

export interface Period {
  key: PeriodKey;
  from: string;
  to: string;
}

export const currentFy = () => financialYearOfDay(todayIST());

/** The current financial year and the five before it. */
export const recentFys = (extra: number[] = []) => {
  const now = currentFy();
  const years = new Set<number>([...Array.from({ length: 6 }, (_, i) => now - i), ...extra]);
  return Array.from(years).filter((y) => y <= now + 1).sort((a, b) => b - a);
};

/** The days a period covers; "" when open-ended. */
export function periodRange(p: Period): { from: string; to: string } {
  if (p.key === "all") return { from: "", to: "" };
  if (p.key === "custom") return { from: p.from, to: p.to };
  return fyRange(Number(p.key.slice(3)));
}

export const periodLabel = (p: Period) => {
  if (p.key === "all") return "All time";
  if (p.key === "custom") return `${p.from || "start"} to ${p.to || "today"}`;
  return fyLabel(Number(p.key.slice(3)));
};
