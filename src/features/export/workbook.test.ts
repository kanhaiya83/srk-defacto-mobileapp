import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx-js-style';

import { sheetSection } from './section';
import { workbookBytes } from './workbook';

const section = sheetSection({
  title: 'Bills',
  info: [{ label: 'Company', value: 'Alpha' }],
  columns: [
    { label: 'Bill', value: (row: { no: string; bags?: number }) => row.no },
    { label: 'Bags', value: (row) => row.bags, number: true, total: 7 },
  ],
  rows: [{ no: 'A', bags: 7 }, { no: 'B' }],
  totals: true,
  belowBlocks: [{ title: 'Weights', rows: [{ label: 'Net', value: 12.5 }] }],
});

describe('spreadsheet export', () => {
  it('writes a file Excel can open, with figures as numbers', () => {
    const book = XLSX.read(workbookBytes([{ name: 'A/B', section }]), { type: 'array' });
    expect(book.SheetNames).toEqual(['A B']);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets['A B'], { header: 1, blankrows: false });
    expect(rows.map((row) => row.filter((cell) => cell !== ''))).toEqual([
      ['Bills'],
      ['Company', 'Alpha'],
      [],
      ['Bill', 'Bags'],
      ['A', 7],
      ['B', 0],
      ['TOTAL', 7],
      [],
      ['Weights'],
      ['Net', 12.5],
    ]);
  });

  it('gives sheets with the same name their own', () => {
    const book = XLSX.read(
      workbookBytes([
        { name: 'X', section },
        { name: 'X', section },
      ]),
      { type: 'array' }
    );
    expect(book.SheetNames).toEqual(['X', 'X 2']);
  });
});
