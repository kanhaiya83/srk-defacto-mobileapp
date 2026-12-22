import { describe, expect, it, vi } from "vitest";

import type { StockLedgerEntry } from "@/api/operations-api";
import { applyFilters, buildLookupMaps, computeTotals, defaultFilters, summaryCardFilters, type FilterState } from "./helpers";

// helpers.ts imports types and one label helper from the API module; keep the
// test free of the HTTP client.
vi.mock("@/api/operations-api", () => ({ originSourceLabel: () => "" }));

const row = (entry_no: string, original_bags: number, consumed_bags: number): StockLedgerEntry =>
  ({
    _id: entry_no,
    entry_no,
    source_type: "INWARD",
    commodity_id: "c1",
    original_bags,
    original_weight: original_bags * 50,
    original_amount: original_bags * 500,
    rate_per_kg: 10,
    allocated_bags: 0,
    allocated_weight: 0,
    outward_allocated_bags: 0,
    outward_allocated_weight: 0,
    consumed_bags,
    consumed_weight: consumed_bags * 50,
    outward_bags: 0,
    outward_weight: 0,
    transferred_bags: 0,
    transferred_weight: 0,
    createdAt: "2026-11-20T05:00:00.000Z",
  }) as unknown as StockLedgerEntry;

// T-1 is part used; T-2 is fully consumed, so the table hides it by default.
const entries = [row("T-1", 100, 40), row("T-2", 50, 50)];
const maps = buildLookupMaps([], [], [], [], [], [], [], []);

const cards = (filters: FilterState) => computeTotals(applyFilters(entries, summaryCardFilters(filters), maps));
const table = (filters: FilterState) => applyFilters(entries, filters, maps).map((e) => e.entry_no);

describe("inventory summary cards", () => {
  it("count fully used rows even though the table hides them", () => {
    expect(table(defaultFilters)).toEqual(["T-1"]);
    const t = cards(defaultFilters);
    expect(t.consumed_bags).toBe(90);
    expect(t.available_bags).toBe(60);
    expect(t.total_bags).toBe(150);
  });

  it("stay the same whichever card is picked; only the table narrows", () => {
    const before = cards(defaultFilters);
    for (const status of ["AVAILABLE", "CONSUMED", "DISPATCHED", "PRELOT"] as const) {
      expect(cards({ ...defaultFilters, status })).toEqual(before);
    }
    expect(table({ ...defaultFilters, status: "CONSUMED" })).toEqual(["T-1", "T-2"]);
    expect(table({ ...defaultFilters, status: "DISPATCHED" })).toEqual([]);
  });

  it("still follow the other filters", () => {
    expect(cards({ ...defaultFilters, commodity: ["other"] }).total_bags).toBe(0);
  });
});
