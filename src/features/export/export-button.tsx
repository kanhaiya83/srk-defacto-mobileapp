import { useState } from 'react';

import { useExport, type ExcelExport } from './use-export';
import { ActionSheet } from '@/components/list-screen';
import { Button } from '@/components/ui/button';
import type { PrintDocument } from '@/features/print/html';
import { canSharePdf } from '@/features/print/print';
import { usePrint } from '@/features/print/print-buttons';

/** One button for everything a list or report can be turned into. */
export function ExportButton({
  what,
  excel,
  csv,
  print,
  disabled,
}: {
  /** What is exported, for screen readers: "stock ledger". */
  what: string;
  excel?: () => ExcelExport;
  csv?: { name: string; make: () => (string | number)[][] };
  print?: () => PrintDocument;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const files = useExport();
  const paper = usePrint();
  const toExcel = excel && (() => void files.excel(excel));
  const only = !csv && !print ? toExcel : undefined;

  return (
    <>
      <Button
        label={only ? 'Excel' : 'Export'}
        accessibilityLabel={only ? `Excel of the ${what}` : `Export the ${what}`}
        icon="download-outline"
        variant="outline"
        size="sm"
        style={{ minHeight: 44 }}
        disabled={disabled}
        loading={files.busy || paper.busy !== null}
        onPress={only ?? (() => setOpen(true))}
      />
      <ActionSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Export"
        actions={[
          ...(toExcel ? [{ label: 'Excel file', icon: 'grid-outline' as const, onPress: toExcel }] : []),
          ...(csv
            ? [
                {
                  label: 'CSV file',
                  icon: 'document-text-outline' as const,
                  onPress: () => void files.csv(csv.name, csv.make),
                },
              ]
            : []),
          ...(print
            ? [{ label: 'Print', icon: 'print-outline' as const, onPress: () => void paper.run('print', print) }]
            : []),
          ...(print && canSharePdf
            ? [{ label: 'Share PDF', icon: 'share-outline' as const, onPress: () => void paper.run('share', print) }]
            : []),
        ]}
      />
    </>
  );
}
