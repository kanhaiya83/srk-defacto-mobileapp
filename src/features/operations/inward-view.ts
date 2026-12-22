import type { MasterLookups } from './lookups';
import type {
  BillEntry,
  GenerateGrnEntry,
  GenerateGrnEntryItem,
  InwardEntry,
  InwardWeighBridgeEntry,
} from '@/api/operations-api';
import { billsOfInward } from '@/lib/bill-share';
import { EM_DASH, refId, refLabel } from '@/lib/format';
import { wbiOfGrn } from '@/lib/grn-wbi';

/** A bill as one inward received it: cut down to that part, with the whole bill kept beside it. */
export type InwardBill = BillEntry & { _fullBill?: BillEntry };

export interface InwardView {
  inward: InwardEntry;
  bills: InwardBill[];
  grn?: GenerateGrnEntry;
  wbi?: InwardWeighBridgeEntry;
  item?: GenerateGrnEntryItem;
  companyId: string;
  company: string;
  commodity: string;
  grade: string;
  bagType: string;
  bags: number;
  weight: number;
  amount: number;
}

const total = (bills: InwardBill[], key: 'total_bags' | 'bill_weight' | 'amount') =>
  bills.reduce((sum, bill) => sum + (Number(bill[key]) || 0), 0);

/** A bill's company: the server sends it whole, older ones only its id. */
export const billCompany = (bill: BillEntry | undefined, lookups: MasterLookups) => {
  if (!bill) return EM_DASH;
  const whole = [bill.company_id as unknown, bill.company].find((ref) => ref && typeof ref === 'object');
  return whole ? refLabel(whole, 'company_name') : lookups.companyName(refId(bill.company_id));
};

/** An inward entry with everything a screen says about it. */
export function inwardView(
  inward: InwardEntry,
  wbis: InwardWeighBridgeEntry[] | undefined,
  lookups: MasterLookups
): InwardView {
  const bills = billsOfInward(inward) as InwardBill[];
  const { grn, grn_entry_item_data: item } = inward;
  return {
    inward,
    bills,
    grn,
    wbi: wbiOfGrn(wbis, grn),
    item,
    companyId: refId(bills[0]?.company_id),
    company: billCompany(bills[0], lookups),
    commodity: lookups.commodityName(item?.commodity_id),
    grade: lookups.gradeName(item?.grade_id),
    bagType: lookups.bagConfigName(refId(item?.bag_type_id)),
    bags: total(bills, 'total_bags'),
    weight: total(bills, 'bill_weight'),
    amount: total(bills, 'amount'),
  };
}
