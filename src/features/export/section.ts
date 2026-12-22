import type { MultiColBlock, SheetSection, VerticalBlock, VerticalRow } from './workbook';

export type Cell = string | number;

/** One column of an export: its heading, what each row puts there, and what the total row does. */
export interface SheetColumn<Row> {
  label: string;
  value: (row: Row, index: number) => Cell | null | undefined;
  /** Shown with two decimals and thousands separators. */
  number?: boolean;
  total?: Cell;
  width?: number;
}

/** Describes a sheet column by column, so a heading, its values and its total cannot drift apart. */
export function sheetSection<Row>({
  columns,
  rows,
  totals,
  ...rest
}: {
  title: string;
  info?: VerticalRow[];
  columns: SheetColumn<Row>[];
  rows: Row[];
  /** Adds the total row. */
  totals?: boolean;
  belowBlocks?: (VerticalBlock | MultiColBlock)[];
}): SheetSection {
  return {
    ...rest,
    headers: columns.map((column) => column.label),
    rows: rows.map((row, index) => columns.map((column) => column.value(row, index) ?? (column.number ? 0 : '—'))),
    totals: totals ? columns.map((column, index) => column.total ?? (index === 0 ? 'TOTAL' : '')) : undefined,
    numericCols: columns.flatMap((column, index) => (column.number ? [index] : [])),
    colWidths: columns.map((column) => column.width ?? 16),
  };
}
