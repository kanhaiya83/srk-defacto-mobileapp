import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { documentHtml, type PrintDocument } from './html';

/** A phone can hand the document to WhatsApp, mail or a file app. */
export const canSharePdf = true;

const A4 = { width: 595, height: 842 };
const MARGIN = 26;

/** Opens the phone's print dialog, which also shows a preview. */
export async function printDocument(doc: PrintDocument) {
  try {
    await Print.printAsync({
      html: documentHtml(doc),
      orientation: doc.landscape ? Print.Orientation.landscape : Print.Orientation.portrait,
      margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
    });
  } catch (error) {
    // iOS reports closing the dialog as a failure.
    if (!/did not complete|cancel/i.test(String(error))) throw error;
  }
}

export async function sharePdf(doc: PrintDocument) {
  const { uri } = await Print.printToFileAsync({
    html: documentHtml(doc),
    width: doc.landscape ? A4.height : A4.width,
    height: doc.landscape ? A4.width : A4.height,
    margins: { top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN },
  });
  const named = new File(Paths.cache, `${doc.title.replace(/[^\w. -]+/g, '-')}.pdf`);
  if (named.exists) named.delete();
  await new File(uri).move(named);
  await Sharing.shareAsync(named.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
}
