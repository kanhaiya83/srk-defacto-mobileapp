import { describe, expect, it } from 'vitest';

import { cleanNumberText, showNumber } from './number-input';

describe('cleanNumberText', () => {
  it('keeps a half-typed decimal', () => {
    expect(cleanNumberText('1.')).toBe('1.');
    expect(cleanNumberText('1.0')).toBe('1.0');
    expect(cleanNumberText('.5')).toBe('.5');
  });
  it('drops letters and extra points', () => {
    expect(cleanNumberText('12a.5.7')).toBe('12.57');
  });
  it('reads grouped and comma-decimal numbers', () => {
    expect(cleanNumberText('1,45,092.50')).toBe('145092.50');
    expect(cleanNumberText('12,5')).toBe('12.5');
    expect(cleanNumberText('1,450')).toBe('1450');
  });
  it('allows a minus only when asked', () => {
    expect(cleanNumberText('-12')).toBe('12');
    expect(cleanNumberText('-12', { allowNegative: true })).toBe('-12');
    expect(cleanNumberText('1-2', { allowNegative: true })).toBe('12');
  });
  it('cuts decimals from whole-number boxes', () => {
    expect(cleanNumberText('12.7', { integer: true })).toBe('12');
  });
});

describe('showNumber', () => {
  it('leaves blanks blank and keeps zero', () => {
    expect(showNumber('')).toBe('');
    expect(showNumber(null)).toBe('');
    expect(showNumber(Number.NaN)).toBe('');
    expect(showNumber(0)).toBe('0');
  });
  it('rounds calculated figures', () => {
    expect(showNumber(9.0349, 2)).toBe('9.03');
    expect(showNumber(9.5)).toBe('9.5');
  });
});
