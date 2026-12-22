interface Quantity {
  bags: number;
  weight: number;
}

/** What one bag weighs in the stock that is left, which can differ from the original average. */
export const liveWeightPerBag = (left: Quantity, fallback = 0): number =>
  left.bags > 0 && left.weight > 0 ? left.weight / left.bags : fallback;

/**
 * The weight to suggest for `bags`. The last bags take all the weight that is
 * left, however the earlier ones were weighed, so no kilos stay behind.
 */
export const weightForBags = (bags: number, weightPerBag: number, left?: Quantity): number => {
  const weight = left && bags > 0 && bags === left.bags && left.weight > 0 ? left.weight : bags * weightPerBag;
  return Number((weight || 0).toFixed(2));
};
