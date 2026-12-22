import { View } from 'react-native';

import type { GradeFill } from './sale-order';
import type { SaleOrder } from '@/api/operations-api';
import { Badge } from '@/components/ui/badge';
import { Card, SectionHeader } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import type { Qty } from '@/lib/edit-modes';
import { useMasterLookups } from '@/features/operations/lookups';
import { formatNumber, refId } from '@/lib/format';
import { useTheme } from '@/theme';

const quantity = ({ bags, weight }: Qty) => `${formatNumber(bags)} bags · ${formatNumber(weight)} kg`;

/** Green when exactly what was ordered is there, amber when there is more. */
const toneOf = ({ ordered, filled }: GradeFill) =>
  filled.bags > ordered.bags || filled.weight > ordered.weight
    ? 'warning'
    : filled.bags > 0 && filled.bags === ordered.bags
      ? 'success'
      : 'default';

const verdict = ({ ordered, filled }: GradeFill) => {
  const short = ordered.bags - filled.bags;
  if (short > 0) return `${formatNumber(short)} bags short`;
  if (short < 0) return `${formatNumber(-short)} bags over`;
  return filled.bags > 0 ? 'All bags' : '';
};

/** What the buyer ordered, for reference while stock is picked for it. */
export function OrderCard({
  order,
  grades,
  filled,
}: {
  order: SaleOrder;
  grades: GradeFill[];
  /** Also show how much of each grade has been picked. */
  filled?: boolean;
}) {
  const theme = useTheme();
  const lookups = useMasterLookups();
  return (
    <Card>
      <SectionHeader title={`Order #${order.order_no}`} caption={lookups.vendorName(refId(order.vendor_id))} />
      <View style={{ gap: theme.spacing.md }}>
        {grades.map((grade) => (
          <View key={grade.id} accessible style={{ gap: 2 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
              <Text variant="bodyStrong" style={{ flexShrink: 1 }}>
                {grade.name}
              </Text>
              {grade.extra && <Badge label="Not ordered" tone="warning" />}
            </View>
            {!grade.extra && (
              <Text variant="caption" tone="muted" numeric>
                {`Ordered ${quantity(grade.ordered)}`}
              </Text>
            )}
            {filled && (
              <Text variant="caption" tone={toneOf(grade)} numeric>
                {[`Picked ${quantity(grade.filled)}`, !grade.extra && verdict(grade)].filter(Boolean).join(' · ')}
              </Text>
            )}
          </View>
        ))}
      </View>
    </Card>
  );
}
