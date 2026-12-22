export const STOCK_SOURCE_LABEL: Record<string, string> = {
  INWARD: "Inward",
  LOT_OUTPUT: "Lot Output",
  TRANSFER: "Transfer",
  INITIAL_STOCK: "Initial Stock",
};

/** Where a stock entry came from, as shown to people. */
export const stockSourceLabel = (source?: string | null): string =>
  source ? STOCK_SOURCE_LABEL[source] ?? source : "—";
