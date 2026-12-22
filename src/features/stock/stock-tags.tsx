import { View } from 'react-native';

import { Badge, type BadgeTone } from '@/components/ui/badge';
import { MemoBadge } from '@/features/memos/stock-memos';
import { stockSourceLabel } from '@/lib/stock-source';

const SOURCE_TONE: Record<string, BadgeTone> = {
  INWARD: 'info',
  LOT_OUTPUT: 'primary',
  TRANSFER: 'success',
  INITIAL_STOCK: 'warning',
};

/** Where a stock entry came from, its old lot number if it had one, and its memos. */
export function StockTags({
  id,
  entryNo,
  source,
  lotRef,
}: {
  id: string;
  entryNo?: string;
  source?: string;
  lotRef?: string;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      {!!source && <Badge label={stockSourceLabel(source)} tone={SOURCE_TONE[source]} />}
      {!!lotRef && <Badge label={`Old lot ${lotRef}`} tone="warning" />}
      <MemoBadge stockLedgerId={id} entryNo={entryNo} />
    </View>
  );
}
