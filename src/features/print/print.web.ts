import { documentHtml, type PrintDocument } from './html';

/** The browser's print dialog already saves as PDF. */
export const canSharePdf = false;

/** Prints the document from a hidden frame, so the page around it stays as it is. */
export const printDocument = (doc: PrintDocument) =>
  new Promise<void>((resolve) => {
    document.getElementById('print-frame')?.remove();
    const frame = document.createElement('iframe');
    frame.id = 'print-frame';
    frame.title = doc.title;
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    frame.onload = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      resolve();
    };
    frame.srcdoc = documentHtml(doc);
    document.body.appendChild(frame);
  });

export const sharePdf = printDocument;
