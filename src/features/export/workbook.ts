import * as XLSX from 'xlsx-js-style';

type CellStyle = NonNullable<XLSX.CellObject['s']>;

const titleStyle: CellStyle = {
  font: { bold: true, sz: 14, color: { rgb: 'FFFFFF' } },
  fill: { patternType: 'solid', fgColor: { rgb: '1F2937' } },
  alignment: { horizontal: 'center', vertical: 'center' },
};

const headerStyle: CellStyle = {
  font: { bold: true, color: { rgb: 'FFFFFF' } },
  fill: { patternType: 'solid', fgColor: { rgb: '374151' } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border: {
    top: { style: 'thin', color: { rgb: 'D1D5DB' } },
    bottom: { style: 'thin', color: { rgb: 'D1D5DB' } },
    left: { style: 'thin', color: { rgb: 'D1D5DB' } },
    right: { style: 'thin', color: { rgb: 'D1D5DB' } },
  },
};

const cellStyle: CellStyle = {
  alignment: { vertical: 'center' },
  border: {
    top: { style: 'thin', color: { rgb: 'E5E7EB' } },
    bottom: { style: 'thin', color: { rgb: 'E5E7EB' } },
    left: { style: 'thin', color: { rgb: 'E5E7EB' } },
    right: { style: 'thin', color: { rgb: 'E5E7EB' } },
  },
};

const totalsStyle: CellStyle = {
  font: { bold: true },
  fill: { patternType: 'solid', fgColor: { rgb: 'F3F4F6' } },
  alignment: { vertical: 'center' },
  border: {
    top: { style: 'medium', color: { rgb: '9CA3AF' } },
    bottom: { style: 'thin', color: { rgb: '9CA3AF' } },
    left: { style: 'thin', color: { rgb: '9CA3AF' } },
    right: { style: 'thin', color: { rgb: '9CA3AF' } },
  },
};

const labelStyle: CellStyle = {
  font: { bold: true },
  fill: { patternType: 'solid', fgColor: { rgb: 'F9FAFB' } },
  alignment: { vertical: 'center' },
  border: cellStyle.border,
};

export interface VerticalRow {
  label: string;
  value: string | number;
}

export interface VerticalBlock {
  title?: string;
  rows: VerticalRow[];
}

export interface MultiColBlock {
  title?: string;
  // headers excluding the first label column
  headers: string[];
  rows: { label: string; values: (string | number)[] }[];
}

export interface SheetSection {
  title: string;
  // optional info rows shown above table (key/value pairs displayed inline)
  info?: VerticalRow[];
  headers: string[];
  rows: (string | number)[][];
  totals?: (string | number)[];
  // columns where numeric formatting (#,##0.00) should be applied (0-based indexes)
  numericCols?: number[];
  belowBlocks?: (VerticalBlock | MultiColBlock)[];
  colWidths?: number[];
}

const isMultiCol = (b: VerticalBlock | MultiColBlock): b is MultiColBlock => (b as MultiColBlock).headers !== undefined;

function makeCell(v: string | number | undefined | null, style?: CellStyle, numFmt?: string): XLSX.CellObject {
  const isNumber = typeof v === 'number' && !Number.isNaN(v);
  return {
    t: isNumber ? 'n' : 's',
    v: v === undefined || v === null ? '' : (v as any),
    s: { ...(style || {}), ...(numFmt ? { numFmt } : {}) },
  };
}

/** One styled worksheet for `section`. */
function buildSheet(section: SheetSection): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const aoa: XLSX.CellObject[][] = [];
  const merges: XLSX.Range[] = [];
  const colCount = section.headers.length;

  // Title
  aoa.push([
    makeCell(section.title, titleStyle),
    ...Array.from({ length: colCount - 1 }, () => makeCell('', titleStyle)),
  ]);
  merges.push({ s: { r: aoa.length - 1, c: 0 }, e: { r: aoa.length - 1, c: colCount - 1 } });

  // Info rows (label: value, label: value, ...) two cols per pair
  if (section.info && section.info.length) {
    for (const row of section.info) {
      const r: XLSX.CellObject[] = [
        makeCell(row.label, labelStyle),
        makeCell(row.value, cellStyle),
        ...Array.from({ length: Math.max(0, colCount - 2) }, () => makeCell('', cellStyle)),
      ];
      aoa.push(r);
      if (colCount > 2) {
        merges.push({ s: { r: aoa.length - 1, c: 1 }, e: { r: aoa.length - 1, c: colCount - 1 } });
      }
    }
    aoa.push(Array.from({ length: colCount }, () => makeCell('')));
  }

  // Headers
  aoa.push(section.headers.map((h) => makeCell(h, headerStyle)));

  const numericSet = new Set(section.numericCols || []);

  // Body
  for (const row of section.rows) {
    aoa.push(
      row.map((v, i) => makeCell(v, cellStyle, numericSet.has(i) && typeof v === 'number' ? '#,##0.00' : undefined))
    );
  }

  // Totals
  if (section.totals) {
    aoa.push(
      section.totals.map((v, i) =>
        makeCell(v, totalsStyle, numericSet.has(i) && typeof v === 'number' ? '#,##0.00' : undefined)
      )
    );
  }

  // Below blocks
  if (section.belowBlocks) {
    for (const block of section.belowBlocks) {
      aoa.push(Array.from({ length: colCount }, () => makeCell('')));
      if (block.title) {
        aoa.push([
          makeCell(block.title, titleStyle),
          ...Array.from({ length: colCount - 1 }, () => makeCell('', titleStyle)),
        ]);
        merges.push({ s: { r: aoa.length - 1, c: 0 }, e: { r: aoa.length - 1, c: colCount - 1 } });
      }
      if (isMultiCol(block)) {
        aoa.push([
          makeCell('', headerStyle),
          ...block.headers.map((h) => makeCell(h, headerStyle)),
          ...Array.from({ length: Math.max(0, colCount - 1 - block.headers.length) }, () => makeCell('', headerStyle)),
        ]);
        for (const r of block.rows) {
          aoa.push([
            makeCell(r.label, labelStyle),
            ...r.values.map((v) => makeCell(v, cellStyle, typeof v === 'number' ? '#,##0.00' : undefined)),
            ...Array.from({ length: Math.max(0, colCount - 1 - r.values.length) }, () => makeCell('', cellStyle)),
          ]);
        }
      } else {
        for (const r of block.rows) {
          aoa.push([
            makeCell(r.label, labelStyle),
            makeCell(r.value, cellStyle, typeof r.value === 'number' ? '#,##0.00' : undefined),
          ]);
        }
      }
    }
  }

  // Build sheet
  const range: XLSX.Range = { s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: colCount - 1 } };
  for (let r = 0; r < aoa.length; r++) {
    for (let c = 0; c < aoa[r].length; c++) {
      const cell = aoa[r][c];
      if (cell.v === '' && !cell.s) continue;
      const addr = XLSX.utils.encode_cell({ r, c });
      ws[addr] = cell;
    }
  }
  ws['!ref'] = XLSX.utils.encode_range(range);
  ws['!merges'] = merges;
  ws['!cols'] = section.colWidths?.map((w) => ({ wch: w })) || Array.from({ length: colCount }, () => ({ wch: 16 }));
  ws['!rows'] = [{ hpt: 24 }];
  return ws;
}

/** Sections as an .xlsx file, a sheet each. Sheet names are cut to Excel's 31 characters. */
export function workbookBytes(sheets: { name: string; section: SheetSection }[]): Uint8Array {
  const wb = XLSX.utils.book_new();
  const used = new Set<string>();
  for (const { name, section } of sheets) {
    let sheetName = name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Sheet';
    for (let i = 2; used.has(sheetName); i++) sheetName = `${sheetName.slice(0, 28)} ${i}`;
    used.add(sheetName);
    XLSX.utils.book_append_sheet(wb, buildSheet(section), sheetName);
  }
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
}
