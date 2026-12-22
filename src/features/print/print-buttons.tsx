import { useState } from 'react';
import { View } from 'react-native';

import type { PrintDocument } from './html';
import { canSharePdf, printDocument, sharePdf } from './print';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { useTheme } from '@/theme';

/** Runs a print or share job, saying so when it fails. */
export function usePrint() {
  const [busy, setBusy] = useState<'print' | 'share' | null>(null);
  const run = async (job: 'print' | 'share', make: () => PrintDocument | Promise<PrintDocument>) => {
    if (busy) return;
    setBusy(job);
    try {
      await (job === 'print' ? printDocument : sharePdf)(await make());
    } catch {
      toast.error(job === 'print' ? 'Could not print' : 'Could not make the PDF', { description: 'Try again.' });
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}

/** "Print" and, on a phone, "Share PDF". */
export function PrintButtons({
  make,
  disabled,
  what,
}: {
  make: () => PrintDocument | Promise<PrintDocument>;
  disabled?: boolean;
  /** Names the document, where the screen is about something else: "Print GRN". */
  what?: string;
}) {
  const theme = useTheme();
  const { busy, run } = usePrint();
  return (
    <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
      <Button
        label={what ? `Print ${what}` : 'Print'}
        icon="print-outline"
        variant="outline"
        style={{ flex: 1 }}
        disabled={disabled || busy === 'share'}
        loading={busy === 'print'}
        onPress={() => void run('print', make)}
      />
      {canSharePdf && (
        <Button
          label={what ? `Share ${what} PDF` : 'Share PDF'}
          icon="share-outline"
          variant="outline"
          style={{ flex: 1 }}
          disabled={disabled || busy === 'print'}
          loading={busy === 'share'}
          onPress={() => void run('share', make)}
        />
      )}
    </View>
  );
}
