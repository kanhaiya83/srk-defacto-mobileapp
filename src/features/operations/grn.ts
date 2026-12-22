import type { GenerateGrnEntry, GenerateGrnEntryItem, InwardWeighBridgeEntry } from '@/api/operations-api';
import { fmtISTDay, isDayBefore } from '@/lib/ist-date';
import { defaultIdFrom, type MasterFlags } from '@/lib/master-flags';
import { objectId } from '@/lib/object-id';

export type GrnLine = GenerateGrnEntryItem;

export const GRN_LOCKED = 'Locked: used in an inward entry';

export const bagsUsedIn = (grn: Pick<GenerateGrnEntry, 'entries'>) =>
  (grn.entries ?? []).reduce((sum, line) => sum + (line.bags_used || 0), 0);

/** Bags on the truck that no line accounts for yet. */
export const bagsShort = (grn: Pick<GenerateGrnEntry, 'entries' | 'total_bags'>) =>
  Math.max(0, (grn.total_bags || 0) - bagsUsedIn(grn));

export const newLine = (start: Partial<GrnLine> = {}): GrnLine => ({
  commodity_id: '',
  grade_id: '',
  bag_type_id: '',
  base_bag_type_id: '',
  bags_used: 0,
  sample_collected: false,
  sample_not_collected_reason: '',
  location_id: '',
  sub_location_id: '',
  remarks: '',
  vehicle_photo: '',
  ...start,
  _id: objectId(),
});

const placeOf = (line: GrnLine) => [line.commodity_id, line.grade_id, line.location_id, line.sub_location_id].join('-');

/** Lines repeating the commodity, grade and place of one before them. */
export const duplicateLines = (lines: GrnLine[]): string[] =>
  lines
    .filter((line, index) => lines.findIndex((other) => placeOf(other) === placeOf(line)) !== index)
    .map((line) => line._id);

type Entry = MasterFlags & { _id: string };

export interface GrnMasters {
  commodities: Entry[];
  grades: (Entry & { commodity_id: string })[];
  bagTypes: Entry[];
  bagTypeConfigs: (Entry & { bag_type_id: string })[];
  locations: Entry[];
}

/** The bag type behind a line, which older lines record only through its configuration. */
export const bagTypeOf = (line: GrnLine, configs: GrnMasters['bagTypeConfigs']) =>
  line.base_bag_type_id || configs.find((config) => config._id === line.bag_type_id)?.bag_type_id || '';

/**
 * Fills the empty fields of new lines with the masters' defaults, each only
 * where its dropdown offers it: a commodity the truck carries, a grade of that
 * commodity, a configuration of that bag type. What was chosen is never
 * replaced. Returns the same list when there is nothing to fill.
 */
export function withDefaults(lines: GrnLine[], masters: GrnMasters, onTruck?: string[]): GrnLine[] {
  const offered = onTruck ? masters.commodities.filter((item) => onTruck.includes(item._id)) : masters.commodities;
  let changed = false;
  const next = lines.map((line) => {
    const commodity_id = line.commodity_id || defaultIdFrom(offered) || '';
    const bagType = bagTypeOf(line, masters.bagTypeConfigs) || defaultIdFrom(masters.bagTypes) || '';
    const filled: Partial<GrnLine> = {
      commodity_id,
      grade_id:
        line.grade_id || defaultIdFrom(masters.grades.filter((grade) => grade.commodity_id === commodity_id)) || '',
      base_bag_type_id: line.bag_type_id ? line.base_bag_type_id : bagType,
      bag_type_id:
        line.bag_type_id ||
        defaultIdFrom(masters.bagTypeConfigs.filter((config) => config.bag_type_id === bagType)) ||
        '',
      location_id: line.location_id || defaultIdFrom(masters.locations) || '',
    };
    const keys = Object.keys(filled) as (keyof GrnLine)[];
    if (keys.every((key) => (filled[key] ?? '') === (line[key] ?? ''))) return line;
    changed = true;
    return { ...line, ...filled };
  });
  return changed ? next : lines;
}

export interface GrnProblem {
  message: string;
  /** The line and field it is about, when it is about one. */
  line?: string;
  key?: keyof GrnLine | 'wbi_id' | 'date';
}

const REQUIRED: [keyof GrnLine, string][] = [
  ['commodity_id', 'Choose the commodity'],
  ['grade_id', 'Choose the grade'],
  ['bag_type_id', 'Choose the bag configuration'],
  ['bags_used', 'Enter the number of bags'],
  ['location_id', 'Choose the location'],
  ['sub_location_id', 'Choose the sub-location'],
];

/**
 * The first rule a GRN breaks, or null when it can be saved. `saved` are the
 * lines it already had: the server does not keep why a sample is missing, so
 * they are not asked for the reason again.
 */
export function grnProblem(
  grn: { wbi_id: string; date: string; total_bags: number; entries: GrnLine[] },
  wbi: Pick<InwardWeighBridgeEntry, 'date' | 'commodity_ids'> | undefined,
  commodityName: (id: string) => string,
  saved: string[] = []
): GrnProblem | null {
  if (!grn.wbi_id) return { key: 'wbi_id', message: 'Select a WBI' };
  if (grn.entries.length === 0) return { message: 'Add at least one entry' };
  const over = bagsUsedIn(grn) - (grn.total_bags || 0);
  if (over > 0) return { message: `The entries use ${over} more bags than the WBI has` };
  const [duplicate] = duplicateLines(grn.entries);
  if (duplicate) {
    return { line: duplicate, message: 'Two entries have the same commodity, grade, location and sub-location' };
  }
  if (wbi?.date && isDayBefore(grn.date, wbi.date)) {
    return { key: 'date', message: `The GRN date cannot be before the WBI date (${fmtISTDay(wbi.date)})` };
  }
  for (const line of grn.entries) {
    const missing = REQUIRED.find(([key]) => !line[key] || Number(line[key]) < 0);
    if (missing) return { line: line._id, key: missing[0], message: missing[1] };
    if (!line.sample_collected && !line.sample_not_collected_reason?.trim() && !saved.includes(line._id)) {
      return {
        line: line._id,
        key: 'sample_not_collected_reason',
        message: 'Say why no sample was collected',
      };
    }
  }
  const missing = (wbi?.commodity_ids ?? []).filter((id) => !grn.entries.some((line) => line.commodity_id === id));
  if (missing.length > 0 && (wbi?.commodity_ids?.length ?? 0) > 1) {
    return {
      message: `Add an entry for each commodity on the truck. Missing: ${missing.map(commodityName).join(', ')}`,
    };
  }
  return null;
}
