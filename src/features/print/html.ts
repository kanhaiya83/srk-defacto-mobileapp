/** Building blocks for the documents the app prints or sends as a PDF. */

/** HTML that is already safe to put in a document. */
export class Html {
  constructor(readonly text: string) {}
}

type Part = Html | string | number | null | undefined | false | Part[];

const escaped = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const render = (part: Part): string => {
  if (part === null || part === undefined || part === false) return '';
  if (Array.isArray(part)) return part.map(render).join('');
  return part instanceof Html ? part.text : escaped(String(part));
};

/** Everything put into the template is escaped, unless it was made by `markup` itself. */
export const markup = (strings: TemplateStringsArray, ...parts: Part[]) =>
  new Html(strings.reduce((all, text, index) => all + render(parts[index - 1]) + text));

export interface PrintColumn {
  label: string;
  /** Right-aligned, for figures. */
  number?: boolean;
}

/** A bordered table. Rows and the total are one cell per column. */
export const table = (columns: PrintColumn[], rows: Part[][], total?: Part[]) => {
  const cells = (row: Part[]) =>
    row.map((cell, index) => (columns[index].number ? markup`<td class="n">${cell}</td>` : markup`<td>${cell}</td>`));
  return markup`<table>
    <thead>
      <tr>
        ${columns.map(({ label, number }) => (number ? markup`<th class="n">${label}</th>` : markup`<th>${label}</th>`))}
      </tr>
    </thead>
    <tbody>
      ${rows.map(
        (row) =>
          markup`<tr>
            ${cells(row)}
          </tr>`
      )}${
        total &&
        markup`<tr class="total">
          ${cells(total)}
        </tr>`
      }
    </tbody>
  </table>`;
};

/** Label and value lines, as in a summary box. */
export const facts = (rows: [label: string, value: Part][]) =>
  markup`<table class="facts">
    <tbody>
      ${rows.map(
        ([label, value]) =>
          markup`<tr>
            <td>${label}</td>
            <td class="n">${value || '—'}</td>
          </tr>`
      )}
    </tbody>
  </table>`;

/** "WBI No: 12" lines for the head of a document. */
export const details = (rows: [label: string, value: Part][]) =>
  markup`<div class="details">
    ${rows.map(([label, value]) => markup`<div><span>${label}</span><b>${value || '—'}</b></div>`)}
  </div>`;

export const signatures = (names: string[]) =>
  markup`<footer>${names.map((name) => markup`<div>${name}</div>`)}</footer>`;

export interface PrintDocument {
  /** Also the name a saved PDF gets. */
  title: string;
  landscape?: boolean;
  body: Html;
}

const STYLE = `
  * { box-sizing: border-box; }
  body { margin: 0; color: #171717; font: 11px/1.35 -apple-system, Roboto, "Segoe UI", Arial, sans-serif; }
  header { display: flex; justify-content: space-between; gap: 16px; padding-bottom: 8px; border-bottom: 2px solid #171717; }
  header h1 { margin: 0; font-size: 17px; }
  header .right { text-align: right; }
  h2 { margin: 14px 0 5px; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th, td { border: 1px solid #a3a3a3; padding: 3px 5px; text-align: left; vertical-align: top; }
  th { background: #f0f0f0; font-weight: 600; }
  .n { text-align: right; font-variant-numeric: tabular-nums; }
  .total td { font-weight: 700; background: #f7f7f7; }
  .columns { display: flex; gap: 20px; margin-top: 8px; }
  .columns > * { flex: 1; min-width: 0; }
  .details div { display: flex; gap: 6px; }
  .details span { min-width: 88px; color: #525252; }
  .muted { color: #525252; }
  footer { display: flex; gap: 40px; margin-top: 48px; page-break-inside: avoid; }
  footer div { flex: 1; padding-top: 5px; border-top: 1px solid #171717; text-align: center; }
`;

export const documentHtml = ({ title, landscape, body }: PrintDocument) =>
  markup`<!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width" />
        <title>${title}</title>
        <style>
          @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 9mm; }${new Html(STYLE)}
        </style>
      </head>
      <body>
        ${body}
      </body>
    </html>`.text;
