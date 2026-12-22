import { readFileSync } from 'node:fs';

import * as XLSX from 'xlsx-js-style';

import { masters, name, receive, weighIn, type Masters } from './data';
import {
  button,
  choose,
  dropdown,
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  field,
  search,
  signIn,
  test,
  toastText,
} from './support';

test.describe.configure({ mode: 'serial' });

let m: Masters;
let grn: any;
const billing = () => `/operations/inward-entry/billing/${grn._id}`;

test.beforeAll(async ({ playwright }) => {
  const { Api, apiLogin } = await import('./support');
  const request = await playwright.request.newContext();
  const api = new Api(request, await apiLogin(request));
  m = await masters(api);
  grn = await receive(api, m, await weighIn(api, m));
  await request.dispose();
});

test('a received truck waits for its bills', async ({ page }) => {
  await signIn(page, '/operations/inward-entry');
  await search(page, `GRN ${grn.grn_id}`);
  await expect(page.getByText('BILLING PENDING').first()).toBeVisible();
  await expect(page.getByText('100 bags still have no bill').first()).toBeVisible();
  await expectAccessible(page);

  await button(page, 'Filters').click();
  await expect(dropdown(page, 'Grade')).toBeDisabled();
  await choose(page, 'Commodity', name('Zeera'));
  await choose(page, 'Grade', name('MCQ'));
  await expectAccessible(page);
  await button(page, 'Show 0 pending GRNs').click();
  await button(page, 'Filters, 2 on').click();
  await choose(page, 'Grade', name('Bold'));
  await page.getByRole('button', { name: /^Show \d+ pending GRNs$/ }).click();
  await button(page, `Bills and assignment of GRN ${grn.grn_id}`).click();
  await expect(page.getByText('No bills yet')).toBeVisible();
  await expect(button(page, 'Create inward')).toBeDisabled();
});

test('enter two bills, with expenses and tax by the party state', async ({ page, api }) => {
  await signIn(page, billing());
  await button(page, 'Add bill').click();
  await expect(page.getByText(`100 bags of ${name('Bold')} left to bill`)).toBeVisible();
  await button(page, 'Add bill').click();
  await toastText(page, 'Enter the bill number');
  await field(page, 'Bill no').fill('SB-1');
  await field(page, 'E-way no').fill('12345abc');
  await expect(field(page, 'E-way no')).toHaveValue('12345');
  await button(page, 'Add bill').click();
  await toastText(page, 'An e-way number has exactly 12 digits');
  await field(page, 'E-way no').fill('123456789012');
  await choose(page, 'Company', name('Alpha Traders'));
  await choose(page, 'Party', name('Seller'));
  await expect(page.getByText('Rajasthan: CGST and SGST')).toBeVisible();
  await choose(page, 'Agent', name('Agent'));
  await field(page, 'Bags').fill('101');
  await button(page, 'Add bill').click();
  await toastText(page, `Only 100 bags of this grade are left to bill`);
  await field(page, 'Bags').fill('70');
  await field(page, 'Bill weight').fill('3500');
  await field(page, 'Amount').fill('700000');
  await expect(page.getByText('₹200.00/kg')).toBeVisible();
  await button(page, 'Expenses. GST applies to these too').click();
  await field(page, 'Mandi tax').fill('7000');
  await field(page, 'Discount').fill('350');
  await expect(page.getByText('₹7,42,000.00')).toBeVisible();
  await choose(page, 'Freight', 'Paid');
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, 'Save and add another').click();
  await toastText(page, 'Bill SB-1 added');

  await expect(field(page, 'Bill no')).toHaveValue('');
  await expect(page.getByText(`30 bags of ${name('Bold')} left to bill`)).toBeVisible();
  await field(page, 'Bill no').fill('SB-2');
  await choose(page, 'Company', name('Beta Traders'));
  await choose(page, 'Party', name('Seller'));
  await field(page, 'Bags').fill('30');
  await field(page, 'Bill weight').fill('1500.5');
  await field(page, 'Amount').fill('300100');
  await button(page, 'Add bill').click();
  await toastText(page, 'Bill SB-2 added');
  await expect(page.getByText('ASSIGNMENT PENDING')).toBeVisible();

  const bills = await api.get<any[]>(`/api/bill-entries?grn_id=${grn._id}`);
  expect(bills.map((bill) => [bill.bill_number, bill.bill_no, bill.agent_id])).toEqual([
    [1, 'SB-1', m.agent._id],
    [2, 'SB-2', ''],
  ]);
  expect(bills[0]).toMatchObject({
    amount_before_gst: 707000,
    cgst: 17675,
    sgst: 17675,
    net_amount: 742000,
    freight_type_id: 'paid',
    commodity_id: m.commodity._id,
  });
});

test('share the bills out over the entries', async ({ page, api }) => {
  await signIn(page, billing());
  await page.getByRole('button', { name: /^Bill 1, Bill SB-1, 70 bags, Not assigned/ }).click();
  await field(page, 'Bags for entry 1').fill('61');
  await expect(page.getByText('Only 60 bags of this entry are free')).toBeVisible();
  await field(page, 'Bags for entry 1').fill('60');
  await expect(field(page, 'Weight for entry 1')).toHaveValue('3000');
  await expect(button(page, 'Save assignment')).toBeDisabled();
  await field(page, 'Bags for entry 2').fill('10');
  await expect(field(page, 'Weight for entry 2')).toHaveValue('500');
  await expect(page.getByText('Not saved yet')).toBeVisible();
  await expectAccessible(page);

  // Leaving now would lose the figures.
  await page.getByRole('button', { name: 'Go back' }).click();
  await button(page, 'Cancel').click();
  await button(page, 'Save assignment').click();
  await toastText(page, 'Bill SB-1 assigned');
  await page.getByRole('button', { name: /^Bill 1, Bill SB-1, 70 bags, Assigned/ }).click();

  await page.getByRole('button', { name: /^Bill 2, / }).click();
  await expect(page.getByText('0 bags free for this bill', { exact: true })).toBeVisible();
  await button(page, 'Put the whole bill on entry 2').click();
  await expect(field(page, 'Weight for entry 2')).toHaveValue('1500.5');
  await button(page, 'Save assignment').click();
  await toastText(page, 'Bill SB-2 assigned');
  await expect(page.getByText('READY FOR INWARD')).toBeVisible();
  await expect(button(page, 'Create inward')).toBeEnabled();
  expect((await api.get<any[]>(`/api/bill-assignments?grn_id=${grn._id}`)).length).toBe(3);
});

test('changing a bill clears its assignment; an adjustment changes what must be assigned', async ({ page }) => {
  await signIn(page, billing());
  await page.getByRole('button', { name: /^Bill 2, / }).click();
  await button(page, 'Edit bill SB-2').click();
  await expect(field(page, 'Bill weight')).toHaveValue('1500.5');
  await button(page, 'Adjustments. What goes into stock differs from the printed bill').click();
  await field(page, 'Weight adjustment').fill('-0.5');
  await button(page, 'Save changes').click();
  await toastText(page, 'Bill SB-2 updated');
  await expect(page.getByText('ASSIGNMENT PENDING')).toBeVisible();
  const card = page.getByRole('button', { name: /^Bill 2, / });
  if ((await card.getAttribute('aria-expanded')) === 'false') await card.click();
  await expect(page.getByText('30 bags, 1,500 kg')).toBeVisible();
  await button(page, 'Put the whole bill on entry 2').click();
  await button(page, 'Save assignment').click();
  await toastText(page, 'Bill SB-2 assigned');
});

test('create the stock, after which only paperwork can change', async ({ page, api }) => {
  await signIn(page, billing());
  await button(page, 'Create inward').click();
  await expect(page.getByText(`Create inward for GRN ${grn.grn_id}?`)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Create inward' }).click();
  await toastText(page, 'Inward created');
  await expect(page.getByText('In stock, so the bills are locked')).toBeVisible();
  await expect(button(page, 'Create inward')).toHaveCount(0);
  await expect(button(page, 'Add bill')).toHaveCount(0);

  // One inward per entry and company: Alpha in both rows, Beta in the second.
  const inwards = (await api.get<any[]>('/api/inward-entries')).filter((item) => item.grn_id._id === grn._id);
  expect(inwards.map((item) => item.total_bags).sort((a, b) => a - b)).toEqual([10, 30, 60]);

  await page.getByRole('button', { name: /^Bill 1, / }).click();
  await expect(button(page, 'Delete bill SB-1')).toHaveCount(0);
  await button(page, 'Edit bill SB-1').click();
  await expect(page.getByText('In stock, so only the paperwork can change')).toBeVisible();
  await expect(field(page, 'Bags')).toHaveCount(0);
  await field(page, 'Bill no').fill('SB-1A');
  await button(page, 'Save changes').click();
  await toastText(page, 'Bill SB-1A updated');
});

test('created inwards show only their part of each bill', async ({ page }) => {
  await signIn(page, '/operations/inward-entry');
  await page.getByRole('tab', { name: 'Created inwards' }).click();
  await search(page, `${grn.grn_id} ${name('Alpha Traders')}`);
  await expect(page.getByLabel(/^Total\. Bags 70, Weight 3,500/)).toBeVisible();
  await expectAccessible(page);
  await page
    .getByRole('button', { name: /^Inward .*COMPANY/ })
    .first()
    .click();
  await page.getByRole('button', { name: /^Bill SB-1A/ }).click();
  // The whole bill, not the part.
  await expect(page.getByText('₹7,42,000.00')).toBeVisible();
  await expectAccessible(page);
  await button(page, 'Back to inward').click();
  await expect(page.getByText('Bags on the GRN')).toBeVisible();
});

test('the challan report adds up, exports and prints', async ({ page }) => {
  await signIn(page, '/operations/challan-report');
  await search(page, `${grn.grn_id} ${name('Beta Traders')}`);
  await page
    .getByRole('button', { name: /^Inward .*COMPANY/ })
    .first()
    .click();
  await expect(page.getByText('Weight check')).toBeVisible();
  // 8,000 − 3,000 kg on the bridge, less 100 bags of 0.9 kg, against 5,000.5 kg billed.
  await expect(page.getByText('4,910 kg')).toBeVisible();
  await expect(page.getByText('-90.5 kg')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await button(page, 'Export to Excel').click();
  const download = page.waitForEvent('download');
  await button(page, 'All four in one file').click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^Challan-.*\.xlsx$/);
  const book = XLSX.read(readFileSync(await file.path()));
  expect(book.SheetNames).toEqual(['GRN summary', 'Firm and challan-wise', 'Export report', 'GRN summary (final)']);
  const rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets['GRN summary'], { header: 1 });
  expect(rows.find((row) => row[0] === 'TOTAL')?.slice(6, 8)).toEqual([30, 1500]);

  await button(page, 'Print GRN').click();
  await expect(page.frameLocator('#print-frame').getByText('SB-1A')).toBeAttached();
});
