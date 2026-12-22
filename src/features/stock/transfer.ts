import type { StockSource } from './rows';
import type { StockTransfer, TransferChallan } from '@/api/operations-api';
import type { Qty } from '@/lib/edit-modes';
import { EM_DASH, formatNumber, refId, refLabel } from '@/lib/format';

const TOLERANCE = 0.01;

/**
 * Why the server would refuse this quantity. Weight moves with its bags: a
 * transfer may leave neither bags without weight nor weight without bags.
 */
export function transferProblem({ entryNo, left }: Pick<StockSource, 'entryNo' | 'left'>, { bags, weight }: Qty) {
  if (bags === left.bags) {
    return Math.abs(weight - left.weight) > TOLERANCE
      ? `#${entryNo}: moving all ${bags} bags left must move all ${formatNumber(left.weight)} kg left with them`
      : null;
  }
  if (left.weight <= TOLERANCE) return null;
  if (!(weight > 0)) return `#${entryNo}: enter a weight above 0`;
  if (weight >= left.weight - TOLERANCE) {
    return `#${entryNo}: ${formatNumber(weight)} kg is all the weight left, but ${left.bags - bags} bags would stay with none`;
  }
  return null;
}

export const transferNo = (transfer: Pick<StockTransfer, 'transfer_no'>) => `TR-${transfer.transfer_no}`;
export const challanNo = (challan: Pick<TransferChallan, 'challan_no'>) => `IT-${challan.challan_no}`;

/** The truck's challan; transfers made before challans existed have none. */
export const challanOf = (transfer: StockTransfer) =>
  transfer.challan_id && typeof transfer.challan_id === 'object'
    ? (transfer.challan_id as { _id: string; challan_no: number })
    : null;

const text = (value: string) => (value === EM_DASH ? '' : value);

/** "Godown A › Bay 1" from a populated location. */
export function placeOf(location: unknown, subLocationId?: string) {
  const places = (location as { sub_locations?: { id: string; name: string }[] } | null)?.sub_locations ?? [];
  const row = places.find((place) => place.id === subLocationId)?.name ?? subLocationId;
  return [text(refLabel(location, 'location_name')), row].filter(Boolean).join(' › ') || EM_DASH;
}

/** Whose stock it is: a company's, or else that of a whole group. */
export const ownerOf = (company: unknown, group: unknown) =>
  text(refLabel(company, 'company_name')) || `${refLabel(group, 'group_name')} (group)`;

export const destinationOf = (challan: TransferChallan) =>
  `${ownerOf(challan.to_company_id, challan.to_company_group_id)}, ${placeOf(challan.to_location_id, challan.to_sub_location_id)}`;

const distinct = (values: string[]) => [...new Set(values)].join(', ') || EM_DASH;

/** Every place the truck was loaded at. */
export const sourcesOf = (challan: TransferChallan) =>
  distinct(challan.transfers.map((row) => placeOf(row.from_location_id, row.from_sub_location_id)));

/** The populated stock entry the bags came from. */
const source = (transfer: StockTransfer) =>
  (transfer.from_stock_ledger_id && typeof transfer.from_stock_ledger_id === 'object'
    ? transfer.from_stock_ledger_id
    : {}) as Record<string, unknown>;

export const commodityOf = (transfer: StockTransfer) => refLabel(source(transfer).commodity_id, 'commodity_name');
export const gradeOf = (transfer: StockTransfer) => refLabel(source(transfer).grade_id, 'grade_name');
export const entryNoOf = (entry: unknown) => refLabel(entry, 'entry_no');

export const itemsOf = (challan: TransferChallan) =>
  distinct(
    challan.transfers.filter((row) => row.status === 'ACTIVE').map((row) => `${commodityOf(row)} ${gradeOf(row)}`)
  );

/** Within ten grams there is no difference. */
export const differenceTone = (difference: number | null) =>
  difference === null || Math.abs(difference) <= TOLERANCE ? 'default' : difference < 0 ? 'danger' : 'warning';

/** What the empty bags of these rows weigh. */
export const bagWeightOf = (
  rows: { ledger: string; bags: number }[],
  entries: { _id: string; bag_type_id?: any }[] | undefined,
  configs: { _id: string; bag_weight?: number }[]
) =>
  rows.reduce((sum, row) => {
    const bag = entries?.find((entry) => entry._id === row.ledger)?.bag_type_id;
    const each = bag?.bag_weight ?? configs.find((config) => config._id === refId(bag))?.bag_weight;
    return sum + row.bags * (Number(each) || 0);
  }, 0);
