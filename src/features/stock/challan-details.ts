import type { TransferChallan, TransferChallanHeader } from '@/api/operations-api';

/** The challan's vehicle and kanta fields as the inputs hold them. */
export interface ChallanDetailsValues {
  book_no: string;
  vehicle_no: string;
  driver_name: string;
  mobile_no: string;
  eway_no: string;
  transporter: string;
  bilty_no: string;
  no_weighbridge: boolean;
  weigh_bridge_id: string;
  slip_number: string;
  weight_fully_loaded: string;
  empty_weight: string;
  /** Blank: worked out from the bags. */
  less_bardana: string;
}

export type ChallanDetailsKey = keyof ChallanDetailsValues;

export const emptyChallanDetails = (): ChallanDetailsValues => ({
  book_no: '',
  vehicle_no: '',
  driver_name: '',
  mobile_no: '',
  eway_no: '',
  transporter: '',
  bilty_no: '',
  no_weighbridge: false,
  weigh_bridge_id: '',
  slip_number: '',
  weight_fully_loaded: '',
  empty_weight: '',
  less_bardana: '',
});

const text = (v: unknown) => (v === undefined || v === null ? '' : String(v));

export const challanDetailsFrom = (c: TransferChallan): ChallanDetailsValues => ({
  book_no: text(c.book_no),
  vehicle_no: text(c.vehicle_no),
  driver_name: text(c.driver_name),
  mobile_no: text(c.mobile_no),
  eway_no: text(c.eway_no),
  transporter: text(c.transporter),
  bilty_no: text(c.bilty_no),
  no_weighbridge: !!c.no_weighbridge,
  weigh_bridge_id: c.weigh_bridge_id?._id ?? '',
  slip_number: text(c.slip_number),
  weight_fully_loaded: text(c.weight_fully_loaded),
  empty_weight: text(c.empty_weight),
  less_bardana: text(c.less_bardana),
});

const numberOrUndefined = (v: string) => (v.trim() === '' ? undefined : Number(v));

export const toChallanHeader = (v: ChallanDetailsValues): TransferChallanHeader => ({
  book_no: v.book_no.trim(),
  vehicle_no: v.vehicle_no.trim(),
  driver_name: v.driver_name.trim(),
  mobile_no: v.mobile_no.trim(),
  eway_no: v.eway_no.trim(),
  transporter: v.transporter.trim(),
  bilty_no: v.bilty_no.trim(),
  no_weighbridge: v.no_weighbridge,
  weigh_bridge_id: v.no_weighbridge ? undefined : v.weigh_bridge_id,
  slip_number: v.no_weighbridge ? undefined : v.slip_number.trim(),
  weight_fully_loaded: v.no_weighbridge ? undefined : numberOrUndefined(v.weight_fully_loaded),
  empty_weight: v.no_weighbridge ? undefined : numberOrUndefined(v.empty_weight),
  less_bardana: numberOrUndefined(v.less_bardana) ?? null,
});

/** Mirrors the server: unless the truck was not weighed, the kanta details are required. */
export const challanDetailsError = (v: ChallanDetailsValues): [ChallanDetailsKey, string] | null => {
  if (v.less_bardana.trim() !== '' && !(Number(v.less_bardana) >= 0)) {
    return ['less_bardana', 'Less bardana must be 0 or more'];
  }
  if (v.no_weighbridge) return null;
  if (!v.weigh_bridge_id) return ['weigh_bridge_id', 'Select the weigh bridge'];
  if (!v.slip_number.trim()) return ['slip_number', 'Enter the slip number'];
  const loaded = Number(v.weight_fully_loaded);
  const empty = Number(v.empty_weight);
  if (!(loaded > 0)) return ['weight_fully_loaded', 'Enter the loaded truck weight'];
  if (!(empty > 0)) return ['empty_weight', 'Enter the empty truck weight'];
  if (loaded <= empty) return ['empty_weight', 'Loaded weight must be more than the empty weight'];
  return null;
};

/** Slip figures from the inputs: kanta = loaded − empty, net = kanta − bardana, difference = net − sheet. */
export const challanFigures = (v: ChallanDetailsValues, sheetWeight: number, autoBardana: number) => {
  const bardana = v.less_bardana.trim() === '' ? autoBardana : Number(v.less_bardana);
  const loaded = Number(v.weight_fully_loaded);
  const empty = Number(v.empty_weight);
  const kanta = v.no_weighbridge || !(loaded > 0) || !(empty > 0) ? null : loaded - empty;
  const net = kanta === null ? null : kanta - bardana;
  return { bardana, kanta, net, difference: net === null ? null : net - sheetWeight };
};
