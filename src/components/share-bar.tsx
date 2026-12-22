import { View } from 'react-native';

import { Text } from './ui/text';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

/**
 * Colours for the parts of a chart, in a fixed order that people with colour
 * blindness can tell apart when the parts touch. A part keeps its colour
 * wherever it is drawn. They are for marks only; text keeps its own colours.
 */
const SERIES = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b'],
};

export function useSeriesColors() {
  return useTheme().dark ? SERIES.dark : SERIES.light;
}

export interface Part {
  label: string;
  value: number;
  /** Its place in the fixed colour order. */
  series: number;
}

/** A coloured dot and its name. */
export function LegendKey({ label, series }: { label: string; series: number }) {
  const colors = useSeriesColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: colors[series] }} />
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}

export function Legend({ parts }: { parts: Omit<Part, 'value'>[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 }}>
      {parts.map((part) => (
        <LegendKey key={part.label} {...part} />
      ))}
    </View>
  );
}

/**
 * What something is made up of, as one segmented bar. `of` is the length of the
 * full track, so that bars under each other can be compared.
 */
export function ShareBar({ parts, of, height = 14 }: { parts: Part[]; of?: number; height?: number }) {
  const colors = useSeriesColors();
  const theme = useTheme();
  const shown = parts.filter((part) => part.value > 0);
  const total = shown.reduce((sum, part) => sum + part.value, 0);
  const track = Math.max(of ?? total, total);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={shown.map((part) => `${part.label} ${formatNumber(part.value)}`).join(', ') || 'Nothing'}
      style={{
        height,
        flexDirection: 'row',
        gap: 2,
        borderTopRightRadius: 4,
        borderBottomRightRadius: 4,
        overflow: 'hidden',
        backgroundColor: of === undefined ? theme.colors.surfaceAlt : undefined,
      }}
    >
      {shown.map((part, index) => (
        <View
          key={part.label}
          style={{
            flexGrow: part.value,
            flexBasis: 0,
            minWidth: 2,
            backgroundColor: colors[part.series],
            ...(index === shown.length - 1 && { borderTopRightRadius: 4, borderBottomRightRadius: 4 }),
          }}
        />
      ))}
      {track > total && <View style={{ flexGrow: track - total, flexBasis: 0 }} />}
    </View>
  );
}
