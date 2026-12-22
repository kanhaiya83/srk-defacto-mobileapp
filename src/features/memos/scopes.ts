import type { Ionicons } from '@expo/vector-icons';

import type { MemoKind, MemoScope, MemoSourceLabel } from '@/api/memo-api';
import { usePermissions } from '@/hooks/use-permissions';
import { formatDate, formatNumber } from '@/lib/format';
import type { Permission } from '@/types/auth';

export const KIND_ICON: Record<MemoKind, keyof typeof Ionicons.glyphMap> = {
  PHOTO: 'camera-outline',
  VIDEO: 'videocam-outline',
  AUDIO: 'mic-outline',
  NOTE: 'document-text-outline',
};

export const KIND_LABEL: Record<MemoKind, string> = {
  PHOTO: 'Photo',
  VIDEO: 'Video',
  AUDIO: 'Voice note',
  NOTE: 'Note',
};

export interface ScopeGrade {
  id: string;
  name: string;
  /** e.g. "3 batches" or "2 lines". */
  note?: string;
}

interface ScopeMeta {
  /** Any of these lets a user add memos. Mirrors the server's rule. */
  addPermissions: Permission[];
  /** The row for memos about the whole record: "Whole lot", "Whole truck". */
  wholeName: string;
  /** "lot", "truck", "entry", for "… once the entry is saved". */
  noun: string;
  /** Records without grades: one row, no "applies to every grade" note. */
  gradeless: boolean;
  description: string;
}

const GRADED = "A grade's memos show on every batch of that grade, wherever it is used next.";

/** Everything the memo screens need to know about each kind of record. */
export const SCOPE_META: Record<MemoScope, ScopeMeta> = {
  LOT: { addPermissions: ['lot:update'], wholeName: 'Whole lot', noun: 'lot', gradeless: false, description: GRADED },
  LOT_INPUT: {
    addPermissions: ['lot:create', 'lot:update'],
    wholeName: 'Lot input',
    noun: 'lot',
    gradeless: true,
    description: 'About what went into this lot. Output memos are kept separately.',
  },
  PRELOT: {
    addPermissions: ['prelot:create', 'prelot:update'],
    wholeName: 'Whole pre-lot',
    noun: 'pre-lot',
    gradeless: true,
    description: 'Photos, videos, voice notes and notes about this pre-lot.',
  },
  GRN: {
    addPermissions: ['grn:update', 'inward-entry:create', 'inward-entry:update'],
    wholeName: 'Whole truck',
    noun: 'GRN',
    gradeless: false,
    description: GRADED,
  },
  INITIAL_STOCK: {
    addPermissions: ['initial-stock:create', 'initial-stock:update'],
    wholeName: 'Whole entry',
    noun: 'entry',
    gradeless: false,
    description: GRADED,
  },
  WBI: {
    addPermissions: ['wbi:create', 'wbi:update'],
    wholeName: 'Whole truck',
    noun: 'entry',
    gradeless: true,
    description: 'About this truck at the weigh bridge.',
  },
  WBO: {
    addPermissions: ['wbo:create', 'wbo:update'],
    wholeName: 'Whole truck',
    noun: 'entry',
    gradeless: true,
    description: 'About this truck at the outward weigh bridge: load, seal, slip.',
  },
  OUTWARD: {
    addPermissions: ['outward:create', 'outward:update'],
    wholeName: 'Whole outward',
    noun: 'outward',
    gradeless: true,
    description: 'About this dispatch: loading, packing, the truck leaving.',
  },
};

/** Can this user add memos to this kind of record? */
export function useCanAddMemos(scopeType: MemoScope) {
  const { canAny } = usePermissions();
  return canAny(...SCOPE_META[scopeType].addPermissions);
}

export function sourceLine(source: MemoSourceLabel | null): string {
  if (!source) return 'Opening stock';
  return [source.title, source.vehicle_no, source.date && formatDate(source.date)].filter(Boolean).join(' · ');
}

/** The grades on a GRN, one row each however many lines share it. */
export function gradesOfGrn(
  entries: { grade_id: string; bags_used?: number }[] | undefined,
  gradeName: (id: string) => string
): ScopeGrade[] {
  const grades = new Map<string, { lines: number; bags: number }>();
  for (const entry of entries ?? []) {
    if (!entry.grade_id) continue;
    const grade = grades.get(entry.grade_id) ?? { lines: 0, bags: 0 };
    grade.lines += 1;
    grade.bags += Number(entry.bags_used) || 0;
    grades.set(entry.grade_id, grade);
  }
  return Array.from(grades, ([id, { lines, bags }]) => ({
    id,
    name: gradeName(id),
    note: `${formatNumber(bags)} bags${lines > 1 ? ` · ${lines} lines` : ''}`,
  }));
}
