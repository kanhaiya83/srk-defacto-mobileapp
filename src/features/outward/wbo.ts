import type { OutwardEntry, OutwardWeighBridgeEntry } from '@/api/operations-api';
import { isValidVehicleNumber, VEHICLE_FORMAT_HINT } from '@/features/operations/vehicle';
import { formatNumber, refId, refLabel } from '@/lib/format';
import { fmtISTDay, isDayBefore, istDayOf, todayIST } from '@/lib/ist-date';

/** A truck has left once it has both an outward and a loaded weight. */
export const isDispatched = (entry: Pick<OutwardWeighBridgeEntry, 'outward_id' | 'weight_fully_loaded'>) =>
  Boolean(entry.outward_id && entry.weight_fully_loaded);

export const wboStatus = (entry: OutwardWeighBridgeEntry) =>
  isDispatched(entry)
    ? { label: 'Dispatched', tone: 'success' as const }
    : { label: 'Awaiting load', tone: 'warning' as const };

export const WBO_LOCKED = 'Locked — this entry can no longer be changed';

/** "#12 · Mehta Traders" for the outward on the truck. */
export const outwardOnTruck = (entry: Pick<OutwardWeighBridgeEntry, 'outward_id'>) => {
  const outward = entry.outward_id;
  if (!outward || typeof outward !== 'object') return null;
  return [`#${outward.outward_no}`, outward.vendor_id?.vendor_name].filter(Boolean).join(' · ');
};

/** The next number in sequence, one past the highest. */
export const nextWboId = (entries: Pick<OutwardWeighBridgeEntry, 'wbo_id'>[]) =>
  String(1 + entries.reduce((max, entry) => Math.max(max, parseInt(entry.wbo_id, 10) || 0), 0));

/** Outwards no other truck has been weighed for. */
export function freeOutwards(outwards: OutwardEntry[], entries: OutwardWeighBridgeEntry[], self?: string) {
  const taken = new Set(entries.filter((entry) => entry._id !== self).map((entry) => refId(entry.outward_id)));
  return outwards.filter((outward) => !taken.has(outward._id));
}

export const outwardOption = (outward: OutwardEntry) => ({
  value: outward._id,
  label: `#${outward.outward_no} · ${refLabel(outward.vendor_id, 'vendor_name')}`,
  description: `${formatNumber(outward.total_bags)} bags · ${formatNumber(outward.total_weight)} kg · ${fmtISTDay(istDayOf(outward.date))}`,
});

export const wboValues = (entry: OutwardWeighBridgeEntry | undefined, nextId: string) => ({
  wbo_id: entry?.wbo_id ?? nextId,
  date: entry?.date ? istDayOf(entry.date) : todayIST(),
  slip_number: entry?.slip_number ?? '',
  outward_id: refId(entry?.outward_id),
  vehicle_no: entry?.vehicle_no ?? '',
  driver_name: entry?.driver_name ?? '',
  mobile_no: entry?.mobile_no ?? '',
  drivers_license_no: entry?.drivers_license_no ?? '',
  rc_copy_no: entry?.rc_copy_no ?? '',
  empty_weight: (entry?.empty_weight ?? '') as number | '',
  weight_fully_loaded: (entry?.weight_fully_loaded ?? '') as number | '',
});

export type WboValues = ReturnType<typeof wboValues>;
export type WboProblem = { key: keyof WboValues; message: string };

/** What is wrong with a loaded weight, given the empty one. */
export const loadedProblem = (loaded: number | '', empty: number | '' | undefined) =>
  !(Number(loaded) > 0)
    ? 'Loaded weight must be more than 0'
    : Number(loaded) <= Number(empty)
      ? `Loaded weight must be more than the empty weight (${formatNumber(Number(empty))} kg)`
      : null;

/** The first rule broken, in the order the fields appear. `outward` is the one chosen, when the truck is loaded. */
export function wboProblem(form: WboValues, loaded: boolean, outward?: Pick<OutwardEntry, 'date'>): WboProblem | null {
  if (loaded) {
    if (!form.outward_id) return { key: 'outward_id', message: 'Choose the outward' };
    if (outward?.date && isDayBefore(form.date, outward.date)) {
      return { key: 'date', message: `Cannot be before the outward (${fmtISTDay(istDayOf(outward.date))})` };
    }
  }
  if (!form.slip_number.trim()) return { key: 'slip_number', message: 'Slip number is required' };
  if (!(Number(form.empty_weight) > 0)) return { key: 'empty_weight', message: 'Empty weight must be more than 0' };
  if (loaded || form.weight_fully_loaded !== '') {
    const message = loadedProblem(form.weight_fully_loaded, form.empty_weight);
    if (message) {
      return loaded
        ? { key: 'weight_fully_loaded', message }
        : { key: 'empty_weight', message: 'Empty weight must be less than the loaded weight' };
    }
  }
  if (!isValidVehicleNumber(form.vehicle_no)) {
    return { key: 'vehicle_no', message: `This is not a vehicle number. ${VEHICLE_FORMAT_HINT}` };
  }
  return null;
}
