import { describe, expect, it } from "vitest";
import { lotStatus, preLotStatus } from "./lot-status";

describe("preLotStatus", () => {
  it("is pending until a lot takes from it, then partial, then fully consumed", () => {
    expect(preLotStatus(20, 0, 1000, 0)).toMatchObject({ key: "pending", pendingBags: 20, pendingWeight: 1000, pct: 0 });
    expect(preLotStatus(20, 5, 1000, 250)).toMatchObject({ key: "partial", pendingBags: 15, pendingWeight: 750, pct: 25 });
    expect(preLotStatus(20, 20, 1000, 1000)).toMatchObject({ key: "consumed", pendingBags: 0, pct: 100 });
    expect(preLotStatus(0, 0)).toMatchObject({ key: "empty" });
  });
});

describe("lotStatus", () => {
  it("counts output and waste against input", () => {
    expect(lotStatus({ total_input_bags: 10, total_input_weight: 500 })).toMatchObject({ key: "pending", pendingBags: 10, pendingWeight: 500 });
    expect(lotStatus({ total_input_bags: 10, total_input_weight: 500, total_output_bags: 6, total_output_weight: 300 })).toMatchObject({ key: "running", pendingBags: 4, pendingWeight: 200, pct: 60 });
    expect(lotStatus({ total_input_bags: 10, total_output_bags: 9, waste_bags: 1 })).toMatchObject({ key: "processed", pendingBags: 0 });
    expect(lotStatus({ total_input_bags: 10, total_output_bags: 3, is_complete: true })).toMatchObject({ key: "completed", pendingBags: 0 });
  });
});
