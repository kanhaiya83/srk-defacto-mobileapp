/** Text rules for number boxes. Kept apart from the component so they can be tested. */

/** Keeps digits, one decimal point and (when allowed) one leading minus. */
export function cleanNumberText(text: string, opts: { integer?: boolean; allowNegative?: boolean } = {}): string {
  // A pasted "1,45,092.50" is a number; a lone comma is how some keyboards write the point.
  let t = text.trim();
  if (!t.includes('.') && /^-?\d*,\d{0,2}$/.test(t)) t = t.replace(',', '.');
  t = t.replace(/[^0-9.-]/g, '');

  const negative = Boolean(opts.allowNegative) && t.startsWith('-');
  t = t.replace(/-/g, '');

  const point = t.indexOf('.');
  if (point >= 0) {
    const whole = t.slice(0, point);
    const decimals = t.slice(point + 1).replace(/\./g, '');
    t = opts.integer ? whole : `${whole}.${decimals}`;
  }
  return negative ? `-${t}` : t;
}

/** What the box shows when it is not being typed in. */
export function showNumber(value: number | string | null | undefined, digits?: number): string {
  if (value === null || value === undefined || value === '') return '';
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  return digits === undefined ? String(value) : n.toFixed(digits);
}
