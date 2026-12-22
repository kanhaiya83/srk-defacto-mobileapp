import { describe, expect, it } from "vitest";
import { isGrnFullyInwarded } from "./inward-coverage";

const grn = { _id: "g", entries: [{ _id: "i1" }] };
const assignments = [
  { _id: "a1", grn_id: "g", grn_entry_item_id: "i1" },
  { _id: "a2", grn_id: "g", grn_entry_item_id: "i1" },
];

describe("isGrnFullyInwarded", () => {
  it("is false before any inward exists", () => {
    expect(isGrnFullyInwarded(grn, assignments, [])).toBe(false);
  });
  it("notices one company's inward missing from a line another company still has", () => {
    const one = { grn_entry_item_id: "i1", bill_assignment_ids: [{ _id: "a1" }] };
    const two = { grn_entry_item_id: "i1", bill_assignment_ids: ["a2"] };
    expect(isGrnFullyInwarded(grn, assignments, [one])).toBe(false);
    expect(isGrnFullyInwarded(grn, assignments, [one, two])).toBe(true);
  });
  it("treats an old inward without assignments as covering its line", () => {
    expect(isGrnFullyInwarded(grn, assignments, [{ grn_entry_item_id: "i1" }])).toBe(true);
    expect(isGrnFullyInwarded(grn, [], [{ grn_entry_item_id: "i1" }])).toBe(true);
  });
});
