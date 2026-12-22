import { StyleSheet, View } from 'react-native';

import { Text } from './ui/text';
import { fmtSummaryNumber, summarizeTable, type TableSummaryInput } from '@/lib/table-summary';
import { useTheme } from '@/theme';

export interface SummaryStripProps extends TableSummaryInput {
  /** What the figures total, e.g. "Available". Defaults to "Total". */
  title?: string;
  /** For lists shown in quintal or MT. Averages stay per kg either way. */
  formatWeight?: (kg: number) => string;
  /** Figures only this list has. */
  more?: { label: string; value: string | null }[];
}

const kg = (n: number) => `${fmtSummaryNumber(n)} kg`;
const bagCount = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

/**
 * The totals of the rows below it: bags, weight, average weight per bag,
 * average rate and amount. The phone's version of the yellow row under the web
 * client's table headings; a figure the rows can't support is left out.
 */
export function SummaryStrip({ title = 'Total', formatWeight = kg, more = [], ...input }: SummaryStripProps) {
  const theme = useTheme();
  const s = summarizeTable(input);
  const bags = typeof input.bags === 'number' && Number.isFinite(input.bags) ? input.bags : null;

  const figures = [
    { label: 'Bags', value: bags === null ? null : bagCount.format(bags) },
    { label: 'Weight', value: s.totalWeight === null ? null : formatWeight(s.totalWeight) },
    { label: 'Avg weight', value: s.avgWeight === null ? null : kg(s.avgWeight) },
    { label: 'Avg rate', value: s.avgRate === null ? null : `₹${fmtSummaryNumber(s.avgRate)}/kg` },
    { label: 'Amount', value: s.totalAmount === null ? null : `₹${fmtSummaryNumber(s.totalAmount)}` },
    ...more,
  ].filter((figure) => figure.value !== null);

  if (figures.length === 0) return null;

  return (
    <View
      accessible
      accessibilityLabel={`${title}. ${figures.map((f) => `${f.label} ${f.value}`).join(', ')}`}
      style={{
        gap: theme.spacing.sm,
        padding: theme.spacing.md,
        borderRadius: theme.radius.md,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.warning,
        backgroundColor: theme.colors.warningSoft,
      }}
    >
      <Text variant="micro" tone="warning">
        {title.toUpperCase()}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: theme.spacing.xl, rowGap: theme.spacing.sm }}>
        {figures.map((figure) => (
          <View key={figure.label}>
            <Text variant="micro" tone="muted" style={{ fontWeight: '400' }}>
              {figure.label}
            </Text>
            <Text variant="bodyStrong" numeric>
              {figure.value}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}
