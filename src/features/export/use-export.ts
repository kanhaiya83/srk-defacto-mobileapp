import { useState } from 'react';

import { saveFile } from './save-file';
import type { SheetSection } from './workbook';
import { toast } from '@/components/ui/toast';

const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export interface ExcelExport {
  /** File name without its ending. */
  name: string;
  sheets: { name: string; section: SheetSection }[];
}

/** Makes files from what is on screen, one at a time, saying so when it fails. */
export function useExport() {
  const [busy, setBusy] = useState(false);

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await job();
    } catch {
      toast.error('Could not make the file', { description: 'Try again.' });
    } finally {
      setBusy(false);
    }
  };

  return {
    busy,
    excel: (make: () => ExcelExport) =>
      run(async () => {
        const { name, sheets } = make();
        // The spreadsheet writer is large, and most sessions never need it.
        const { workbookBytes } = await import('./workbook');
        await saveFile(`${name}.xlsx`, workbookBytes(sheets), XLSX_TYPE);
      }),
    csv: (name: string, make: () => (string | number)[][]) =>
      run(async () => {
        const cell = (value: string | number) =>
          /[",\n]/.test(String(value)) ? `"${String(value).replace(/"/g, '""')}"` : String(value);
        const text = make().map((row) => row.map(cell).join(','));
        // The mark at the start makes Excel read it as UTF-8.
        await saveFile(`${name}.csv`, `\uFEFF${text.join('\n')}`, 'text/csv');
      }),
  };
}
