import { expect, it } from 'vitest';

import { documentHtml, facts, markup, table } from './html';

/** Space between tags does not show. */
const tight = (text: string) => text.replace(/>\s+/g, '>').replace(/\s+</g, '<');

it('escapes what people typed, but not the markup around it', () => {
  expect(markup`<b>${'<script>&"'}</b>${markup`<i>x</i>`}${null}${false}${0}`.text).toBe(
    '<b>&lt;script&gt;&amp;&quot;</b><i>x</i>0'
  );
});

it('lays out rows and a total under the right columns', () => {
  const { text } = table([{ label: 'Grade' }, { label: 'Bags', number: true }], [['Bold', 40]], ['Total', 40]);
  expect(tight(text)).toContain('<th>Grade</th><th class="n">Bags</th>');
  expect(tight(text)).toContain('<tr><td>Bold</td><td class="n">40</td></tr><tr class="total"><td>Total</td>');
});

it('shows a dash for a missing fact', () => {
  expect(tight(facts([['Slip', '']]).text)).toContain('<td>Slip</td><td class="n">—</td>');
});

it('sets the paper and the title', () => {
  const text = documentHtml({ title: 'GRN <7>', landscape: true, body: markup`<p>Hi</p>` });
  expect(tight(text)).toContain('<title>GRN &lt;7&gt;</title>');
  expect(text).toContain('size: A4 landscape');
  expect(tight(text)).toContain('<body><p>Hi</p></body>');
});
