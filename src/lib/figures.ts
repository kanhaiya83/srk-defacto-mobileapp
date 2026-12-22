/** Number formats for cards and tables: Indian digit grouping. */
export const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const num2 = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const int = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
/** "+1.00" / "−1.00" / "0.00", with a real minus sign. */
export const signed = (n: number, fmt: (v: number) => string) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n))}`;
