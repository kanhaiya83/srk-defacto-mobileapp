import { useState } from 'react';
import { View } from 'react-native';

import { ledgerSources, type StockRow, type StockSource } from './rows';
import { StockPicker } from './stock-picker';
import { useDefaultGroup } from './use-default-group';
import { useCreatePreLot, useStockLedger, useUpdatePreLot, type PreLot } from '@/api/operations-api';
import { toast } from '@/components/ui/toast';
import { MasterSelect } from '@/features/masters/master-select';
import type { MasterLookups } from '@/features/operations/lookups';
import { usePermissions } from '@/hooks/use-permissions';
import { toastApiError } from '@/lib/api-error';
import { formatNumber, refId } from '@/lib/format';
import { istDayOf } from '@/lib/ist-date';
import { useTheme } from '@/theme';

type Taken = Omit<StockRow, 'key' | 'id'>;

const allocationOf = ({ ledger, bags, weight, date }: Taken) => ({
  stock_ledger_id: ledger,
  bags_allocated: bags,
  allocated_weight: weight,
  date: new Date(date).toISOString(),
});

/** A pre-lot's rows with more stock added, the way the server takes them. */
export const withAllocations = (preLot: PreLot, added: Taken[]) => [
  ...preLot.allocations.map((row) => ({
    _id: row._id,
    stock_ledger_id: refId(row.stock_ledger_id),
    bags_allocated: row.bags_allocated,
    allocated_weight: row.allocated_weight,
    date: row.date,
  })),
  ...added.map(allocationOf),
];

/** The stock that can go into a pre-lot: its commodity, its company group. */
export function usePreLotStock(lookups: MasterLookups, commodityId: string, groupId: string) {
  const { can } = usePermissions();
  const allowed = can('inventory:read');
  const query = useStockLedger(
    allowed && commodityId && groupId
      ? { commodity_id: commodityId, company_group_id: groupId, available_only: true }
      : { commodity_id: '', company_group_id: '' }
  );
  return {
    stock: ledgerSources(query.data, lookups).filter((entry) => entry.left.bags > 0),
    loading: query.isFetching,
    empty: allowed
      ? 'No stock is available for this commodity and company group.'
      : 'Your role cannot see the inventory.',
  };
}

export const preLotFrom = (preLot?: PreLot) =>
  preLot?.date ? { day: istDayOf(preLot.date), of: `Pre-Lot #${preLot.prelot_no}` } : undefined;

/**
 * Puts stock into the pre-lot of a lot that is still being made. Every addition
 * is saved at once and is a row of its own; without a pre-lot, the first one
 * creates it.
 */
export function PreLotTopUp({
  preLot,
  lookups,
  onCreated,
}: {
  preLot?: PreLot;
  lookups: MasterLookups;
  onCreated: (preLot: PreLot) => void;
}) {
  const theme = useTheme();
  const create = useCreatePreLot();
  const update = useUpdatePreLot();
  const [commodity, setCommodity] = useState('');
  const [group, setGroup] = useState('');
  useDefaultGroup(lookups, group, setGroup, !preLot);

  const commodityId = preLot ? refId(preLot.commodity_id) : commodity;
  const groupId = preLot ? refId(preLot.company_group_id) : group;
  const { stock, loading, empty } = usePreLotStock(lookups, commodityId, groupId);

  const take = async (row: Taken, entry: StockSource) => {
    const bags = `${formatNumber(row.bags)} bags of #${entry.entryNo}`;
    try {
      if (preLot) {
        await update.mutateAsync({ id: preLot._id, data: { allocations: withAllocations(preLot, [row]) } });
        toast.success(`${bags} added to Pre-Lot #${preLot.prelot_no}`);
      } else {
        const created = await create.mutateAsync({
          date: new Date(row.date).toISOString(),
          commodity_id: commodityId,
          company_group_id: groupId,
          allocations: [allocationOf(row)],
        });
        toast.success(`Pre-Lot #${created.prelot_no} created`, { description: `With ${bags}` });
        onCreated(created);
      }
      return true;
    } catch (error) {
      toastApiError(error, 'Could not add stock to the pre-lot');
      return false;
    }
  };

  return (
    <View style={{ gap: theme.spacing.lg }}>
      {!preLot && (
        <>
          <MasterSelect
            module="commodity"
            label="Commodity"
            required
            noCreate
            value={commodity}
            options={lookups.commodityOptions}
            onChange={setCommodity}
            onDefault={setCommodity}
          />
          <MasterSelect
            module="company-group"
            label="Company group"
            required
            noCreate
            value={group}
            options={lookups.companyGroupOptions}
            onChange={setGroup}
          />
        </>
      )}
      <StockPicker
        title="Inventory"
        caption="Each addition is saved to the pre-lot right away"
        stock={stock}
        loading={loading}
        disabled={loading}
        empty={commodityId && groupId ? empty : 'Select a commodity and company group to see their stock.'}
        from={preLotFrom(preLot)}
        onTake={take}
      />
    </View>
  );
}
