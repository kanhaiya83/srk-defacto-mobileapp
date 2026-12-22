import { describe, expect, it } from 'vitest';

import { joinPhone, splitPhone } from './phone';

describe('splitPhone', () => {
  it('reads the code and the number', () => {
    expect(splitPhone('+971 50 123 4567')).toEqual({ code: '+971', number: '50 123 4567' });
  });
  it('takes a bare number as Indian', () => {
    expect(splitPhone('9876543210')).toEqual({ code: '+91', number: '9876543210' });
    expect(splitPhone('')).toEqual({ code: '+91', number: '' });
  });
  it('reads a code saved without a number', () => {
    expect(splitPhone('+91 ')).toEqual({ code: '+91', number: '' });
  });
});

describe('joinPhone', () => {
  it('round-trips', () => {
    const { code, number } = splitPhone('+91 9876543210');
    expect(joinPhone(code, number)).toBe('+91 9876543210');
  });
  it('saves nothing for a code alone', () => {
    expect(joinPhone('+91', '  ')).toBe('');
  });
});
