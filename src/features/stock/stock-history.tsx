import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useStockLedgerHistory } from '@/api/operations-api';
import { getErrorMessage } from '@/api/request';
import { ErrorState, Loading } from '@/components/ui/feedback';
import { Sheet, SheetBody } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useUnits } from '@/features/inventory/use-units';
import { usePermissions } from '@/hooks/use-permissions';
import { signed } from '@/lib/figures';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme';

const BUCKET: Record<string, string> = {
  ALLOCATED: 'Pre-lot allocation',
  CONSUMED: 'Lot consumption',
  OUTWARD_ALLOCATED: 'Pre-outward allocation',
  OUTWARD: 'Outward dispatch',
  TRANSFERRED: 'Transfer out',
};

const REFERENCE: Record<string, string> = {
  PreLot: 'Pre-Lot',
  PreOutward: 'Pre-Outward',
  OutwardEntry: 'Outward',
  StockTransfer: 'Transfer',
};

/** Every movement of a stock entry, as what it did to the bags available. */
export function StockHistory({ stockLedgerId }: { stockLedgerId: string }) {
  const theme = useTheme();
  const { weight } = useUnits();
  const { data, isLoading, error, refetch } = useStockLedgerHistory(stockLedgerId);
  if (isLoading) return <Loading label="Loading history…" />;
  if (error) return <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />;
  if (!data?.length) return <Text tone="muted">No movements recorded yet.</Text>;

  return (
    <View>
      {data.map((move, index) => {
        // `bags` is the change to a bucket such as "allocated": it growing means less is available.
        const back = move.bags < 0 || (move.bags === 0 && move.weight <= 0);
        const reference = move.reference;
        return (
          <View
            key={move._id}
            accessible
            style={{
              flexDirection: 'row',
              gap: theme.spacing.md,
              paddingVertical: theme.spacing.md,
              borderTopWidth: index ? 1 : 0,
              borderTopColor: theme.colors.border,
            }}
          >
            <Ionicons
              name={back ? 'arrow-down-circle-outline' : 'arrow-up-circle-outline'}
              size={20}
              color={back ? theme.colors.success : theme.colors.mutedText}
            />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">{BUCKET[move.bucket] ?? move.bucket}</Text>
              <Text numeric>
                {`${signed(-move.bags, (bags) => formatNumber(bags))} bags, ${signed(-move.weight, weight)} available`}
              </Text>
              <Text variant="caption" tone="muted">
                {`${REFERENCE[reference.model] ?? reference.model} #${String(reference.id).slice(-6)} · ${formatDateTime(move.date)}`}
              </Text>
              {!!move.remarks && <Text variant="caption">{move.remarks}</Text>}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Opens the history of a stock entry, for those who may see the inventory. */
export function StockHistoryButton({ stockLedgerId, entryNo }: { stockLedgerId: string; entryNo?: string }) {
  const theme = useTheme();
  const { can } = usePermissions();
  const [open, setOpen] = useState(false);
  if (!can('inventory:read')) return null;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`History of stock ${entryNo ?? ''}`}
        hitSlop={8}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          minHeight: 30,
          paddingHorizontal: 10,
          borderRadius: theme.radius.pill,
          backgroundColor: theme.colors.surfaceAlt,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Ionicons name="time-outline" size={14} color={theme.colors.mutedText} />
        <Text variant="label" tone="muted">
          History
        </Text>
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={`History of #${entryNo ?? ''}`}>
        <SheetBody>
          <StockHistory stockLedgerId={stockLedgerId} />
        </SheetBody>
      </Sheet>
    </>
  );
}
