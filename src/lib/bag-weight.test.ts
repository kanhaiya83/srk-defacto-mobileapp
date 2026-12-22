import { describe, expect, it } from "vitest";
import { liveWeightPerBag, weightForBags } from "./bag-weight";

describe("suggested weights", () => {
  it("use what the remaining stock weighs", () => {
    // 100 bags of 50 kg, of which 30 left weighing 1490 kg.
    const left = { bags: 70, weight: 3510 };
    expect(weightForBags(10, liveWeightPerBag(left, 50), left)).toBe(501.43);
    expect(weightForBags(70, 50, left)).toBe(3510);
  });
  it("fall back to the usual weight", () => {
    expect(liveWeightPerBag({ bags: 0, weight: 0 }, 50)).toBe(50);
    expect(weightForBags(4, 50)).toBe(200);
    expect(weightForBags(0, 50, { bags: 0, weight: 12 })).toBe(0);
  });
});
