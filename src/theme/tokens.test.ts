import { describe, expect, it } from 'vitest';

import { darkColors, lightColors, type ThemeColors } from './tokens';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Every text-on-background pairing the components use. */
const pairs: [keyof ThemeColors, keyof ThemeColors][] = [
  ...(['text', 'mutedText', 'faintText'] as const).flatMap((fg) =>
    (['background', 'surface', 'surfaceAlt'] as const).map((bg) => [fg, bg] as [keyof ThemeColors, keyof ThemeColors])
  ),
  ...(['primary', 'success', 'warning', 'danger', 'info'] as const).flatMap(
    (tone) =>
      [
        [tone, 'surface'],
        [tone, 'background'],
        [tone, `${tone}Soft`],
      ] as [keyof ThemeColors, keyof ThemeColors][]
  ),
  ['primaryText', 'primary'],
];

describe.each([
  ['light', lightColors],
  ['dark', darkColors],
])('%s colours', (_mode, colors) => {
  it.each(pairs)('%s on %s meets WCAG AA', (fg, bg) => {
    expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
  });
});
