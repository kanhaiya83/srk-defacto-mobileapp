/** Phone numbers are stored as "+91 9876543210": country code, space, number. */
const HOME_CODE = '+91';

export function splitPhone(value: string | null | undefined): { code: string; number: string } {
  if (!value) return { code: HOME_CODE, number: '' };
  const [first, ...rest] = value.split(' ');
  // Older records hold the bare number.
  return first.startsWith('+') ? { code: first, number: rest.join(' ') } : { code: HOME_CODE, number: value };
}

/** Empty when no number is typed, so a code alone is never saved. */
export const joinPhone = (code: string, number: string): string => {
  const digits = number.trim();
  return digits ? `${code} ${digits}` : '';
};
