import type { Page } from '@playwright/test';

import { emptyBags, masters, name, stockUp, type Masters } from './data';
import {
  button,
  choose,
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  field,
  RUN,
  search,
  signIn,
  test,
  toastText,
} from './support';

test.describe.configure({ mode: 'serial' });

let m: Masters;
let stock: any;
let challan: any;

const idOf = (ref: any) => ref?._id ?? ref;
const refOf = (what: string) => `${what}-${RUN}`;

test.beforeAll(async ({ playwright }) => {
  const { Api, apiLogin } = await import('./support');
  const request = await playwright.request.newContext();
  const api = new Api(request, await apiLogin(request));
  m = await masters(api);
  stock = await stockUp(api, m, { lot_ref: refOf('MOVE') });
  await emptyBags(api, m.jute60, 20);
  await request.dispose();
});

const entry = (line: 1 | 2) => `IS-${stock.stock_no}-${line}`;

async function load(page: Page, line: 1 | 2, bags: string, weight?: string) {
  await button(page, new RegExp(`^Add from #${entry(line)},`)).click();
  await field(page, 'Bags').fill(bags);
  if (weight) await field(page, 'Total weight').fill(weight);
  await button(page, 'Add bags').click();
}

test('correct the bag stock by hand', async ({ page, api }) => {
  await signIn(page, '/operations/bag-stock');
  await expect(page.getByText('Empty').first()).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('tab', { name: 'Adjustments' }).click();
  await button(page, 'Adjust').click();
  await expectAccessible(page);
  await choose(page, 'Bags', new RegExp(`${name('Jute')}.*60`));
  await button(page, 'Save').click();
  await expect(page.getByText('Enter how many bags')).toBeVisible();
  await page.getByRole('tab', { name: 'Take bags away' }).click();
  await field(page, 'Number of bags').fill('7');
  await field(page, 'Remarks').fill(refOf('Torn'));
  await button(page, 'Save').click();
  await toastText(page, 'Bag stock adjusted');

  await search(page, refOf('Torn'));
  await expect(page.getByText(new RegExp(`^[-−]7 · ${name('Jute')}`))).toBeVisible();
  const saved = await api.get<any[]>('/api/bag-stock/manual-entries');
  expect(saved.find((row) => row.remarks === refOf('Torn'))).toMatchObject({ qty: -7, status: 'EMPTY' });
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
});

test('move stock on one truck', async ({ page, api }) => {
  await signIn(page, '/operations/stock-transfer/form');
  await choose(page, 'Company group', new RegExp(name('Traders')));
  await search(page, refOf('MOVE'));

  // All the bags may not leave weight behind.
  await load(page, 2, '50', '2400');
  await toastText(page, new RegExp(`#${entry(2)}: moving all 50 bags left must move all 2,500 kg`));
  await field(page, 'Total weight').fill('2500');
  await button(page, 'Add bags').click();
  await load(page, 1, '20');
  await expect(page.getByText('2 entries · 70 bags · 3,500 kg')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await button(page, 'Next: destination').click();
  await choose(page, 'Location', name('Beta'));
  await button(page, 'Next: truck').click();
  await toastText(page, 'Select the sub-location');
  await choose(page, 'Sub-location', 'Beta row 1');
  await choose(page, 'Company', new RegExp(name('Beta Traders')));
  await field(page, 'Remarks').fill('To the new godown');
  await expectAccessible(page);

  await button(page, 'Next: truck').click();
  await field(page, 'Vehicle no').fill('rj14ca1234');
  await field(page, 'Driver name').fill('Ramesh');
  await field(page, 'Book challan no').fill('IT/7');
  await button(page, 'Create challan').click();
  await expect(page.getByText('Select the weigh bridge').first()).toBeVisible();
  await choose(page, 'Weigh bridge', name('Main Kanta'));
  await field(page, 'Slip no').fill('K-1');
  await field(page, 'Loaded truck').fill('6550');
  await field(page, 'Empty truck').fill('3000');
  // 3,550 weighed, less 70 bags of 0.9 kg, against 3,500 on the sheet.
  await expect(page.getByText('3,487 kg')).toBeVisible();
  await expect(page.getByText('-13 kg')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, 'Create challan').click();
  await toastText(page, /^Challan IT-\d+ created$/);

  challan = (await api.get<any[]>('/api/transfer-challans')).find((item) =>
    item.transfers.some((row: any) => row.from_stock_ledger_id?.entry_no === entry(1))
  );
  expect(challan).toMatchObject({
    vehicle_no: 'RJ-14-CA-1234',
    remarks: 'To the new godown',
    totals: { bags: 70, sheet_weight: 3500, less_bardana: 63, difference: -13 },
  });
  expect(idOf(challan.to_company_id)).toBe(m.company2._id);
});

test('changing the company group takes the stock off the truck', async ({ page }) => {
  await signIn(page, '/operations/stock-transfer/form');
  await choose(page, 'Company group', new RegExp(name('Traders')));
  await search(page, refOf('MOVE'));
  await load(page, 1, '5');
  await expect(page.getByText('1 entry · 5 bags · 250 kg')).toBeVisible();
  await button(page, 'Go back').click();
  await expect(page.getByText('Discard unsaved changes?')).toBeVisible();
  await button(page, 'Discard changes').click();
  await expect(page).toHaveURL(/stock-transfer$/);
});

test('read, correct and export a transfer challan', async ({ page, api }) => {
  await signIn(page, '/operations/transfer-challan-report');
  await search(page, `IT-${challan.challan_no}`);
  await expect(page.getByText('3,487 kg').first()).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  let file = page.waitForEvent('download');
  await button(page, 'Excel of the transfer challans').click();
  expect((await file).suggestedFilename()).toMatch(/^Transfer-Challans.*\.xlsx$/);

  await page.getByText(`IT-${challan.challan_no}`, { exact: true }).last().click();
  await expect(page.getByText(new RegExp(`^TR-${challan.transfers[0].transfer_no} · `))).toBeVisible();
  await expect(page.getByText('Less bardana (auto)')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await button(page, 'Export the challan').click();
  file = page.waitForEvent('download');
  await button(page, 'Excel file').click();
  expect((await file).suggestedFilename()).toBe(`IT-${challan.challan_no}.xlsx`);

  await button(page, 'Edit details').click();
  await field(page, 'Less bardana').fill('50');
  await field(page, 'Transporter').fill('Marwar Roadlines');
  await expectAccessible(page);
  await button(page, 'Save').click();
  await toastText(page, `IT-${challan.challan_no} updated`);
  await expect(page.getByText('Marwar Roadlines')).toBeVisible();
  await expect(page.getByText('Less bardana', { exact: true })).toBeVisible();
  const saved = await api.get<any>(`/api/transfer-challans/${challan._id}`);
  expect(saved).toMatchObject({ less_bardana: 50, vehicle_no: 'RJ-14-CA-1234', totals: { bags: 70, difference: 0 } });
});

test('cancel a transfer', async ({ page, api }) => {
  const moved = challan.transfers.find((row: any) => row.bags === 20);
  await signIn(page, '/operations/stock-transfer');
  await search(page, `TR-${moved.transfer_no}`);
  await expect(page.getByText(`#${entry(1)}`)).toBeVisible();
  await expect(page.getByText(`${name('Zeera')} · ${name('Bold')}`)).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, `Actions for TR-${moved.transfer_no}`).click();
  await button(page, 'Cancel transfer').click();
  await field(page, 'Reason').fill('Wrong grade');
  await expectAccessible(page);
  await button(page, 'Cancel transfer').click();
  await toastText(page, `TR-${moved.transfer_no} cancelled`);
  await expect(page.getByText(/^cancelled$/i).first()).toBeVisible();

  const saved = await api.get<any>(`/api/transfer-challans/${challan._id}`);
  expect(saved.totals.bags).toBe(50);
  expect(saved.transfers.find((row: any) => row._id === moved._id)).toMatchObject({
    status: 'CANCELLED',
    cancelled_reason: 'Wrong grade',
  });
});

test('enter an old lot with two grades and a note', async ({ page, api }) => {
  await signIn(page, '/operations/initial-stock/form');
  await field(page, 'Lot number').fill(refOf('MOVE'));
  await expect(page.getByText('This lot number is already used')).toBeVisible();
  await choose(page, 'Where it came from', 'Other');
  await choose(page, 'Company group', new RegExp(name('Traders')));
  await choose(page, 'Company', new RegExp(name('Alpha Traders')));
  await choose(page, 'Commodity', name('Zeera'));
  await choose(page, 'Warehouse', name('Alpha'));
  await choose(page, 'Sub-location', 'Alpha row 2');

  await choose(page, 'Grade', name('Bold'));
  await choose(page, 'Bag type', name('Jute'));
  await choose(page, 'Bag configuration', /50/);
  await field(page, 'Bags').fill('10');
  await expect(page.getByText('About 500 kg at 50 kg a bag')).toBeVisible();
  await field(page, 'Total weight (kg)').fill('490.5');
  await button(page, 'Create').click();
  await expect(page.getByText('Enter the amount, or 0').first()).toBeVisible();
  await field(page, 'Total amount (₹)').fill('90000');
  await button(page, new RegExp(`^Add memo for ${name('Bold')}`)).click();
  await button(page, 'Write a note').click();
  await field(page, 'Note').fill('Slightly damp');
  await button(page, 'Save note').click();
  await expect(page.getByText('Slightly damp')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await button(page, 'Another grade').click();
  await choose(page, 'Grade', name('Bold'));
  await choose(page, 'Bag type', name('Jute'));
  await choose(page, 'Bag configuration', /50/);
  await field(page, 'Bags').fill('5');
  await field(page, 'Total weight (kg)').fill('250');
  await field(page, 'Total amount (₹)').fill('0');
  await button(page, 'Create').click();
  await expect(page.getByText('Same grade and bags as grade 1').first()).toBeVisible();
  await choose(page, 'Grade', name('MCQ'));

  await button(page, 'Create').click();
  await expect(page.getByText('Lot number already used')).toBeVisible();
  await button(page, 'Save anyway').click();
  await toastText(page, /^IS-\d+ created$/);

  const saved = (await api.get<any[]>('/api/initial-stocks')).find(
    (item) => item.lot_ref === refOf('MOVE') && item._id !== stock._id
  );
  expect(saved).toMatchObject({
    source: 'OTHER',
    lines: [
      { bags: 10, weight: 490.5 },
      { bags: 5, amount: 0 },
    ],
  });
  const { memos } = await api.get<any>(`/api/memos?scope_type=INITIAL_STOCK&scope_id=${saved._id}`);
  expect(memos).toMatchObject([{ kind: 'NOTE', text: 'Slightly damp', grade_id: m.bold._id }]);
});

test('read an old lot, change it, and keep what was used', async ({ page, api }) => {
  await signIn(page, '/operations/initial-stock');
  await search(page, `IS-${stock.stock_no}`);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, new RegExp(`^Actions for IS-${stock.stock_no} ·`)).click();
  await button(page, 'Delete').click();
  await expect(page.getByText(`IS-${stock.stock_no} cannot be deleted`)).toBeVisible();
  await button(page, 'OK').click();
  await page.getByText(`IS-${stock.stock_no} · Lot ${refOf('MOVE')}`).click();
  await expect(page.getByText(new RegExp(`^#${entry(1)} · `))).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await button(page, 'Edit').click();
  await expect(page.getByText('The date, company, commodity and warehouse are fixed')).toBeVisible();
  await button(page, /^Grade 2, /).click();
  await expect(page.getByText('At least 50, already used')).toBeVisible();
  await field(page, 'Bags').fill('49');
  await button(page, 'Save changes').click();
  await expect(page.getByText('50 bags are already used').first()).toBeVisible();
  await field(page, 'Bags').fill('60');
  await field(page, 'Total weight (kg)').fill('3000');
  await expectAccessible(page);
  await field(page, 'Lot number').fill(refOf('MOVED'));
  await button(page, 'Save changes').click();
  await toastText(page, `IS-${stock.stock_no} updated`);
  const saved = await api.get<any>(`/api/initial-stocks/${stock._id}`);
  expect(saved).toMatchObject({ lot_ref: refOf('MOVED'), lines: [{ bags: 100 }, { bags: 60, weight: 3000 }] });
});

test('delete an old lot nothing was taken from', async ({ page, api }) => {
  const spare = await stockUp(api, m, { lot_ref: refOf('SPARE') });
  await signIn(page, '/operations/initial-stock');
  await search(page, refOf('SPARE'));
  await button(page, new RegExp(`^Actions for IS-${spare.stock_no} ·`)).click();
  await button(page, 'Delete').click();
  await expect(page.getByText(/removes all its grades from the inventory/)).toBeVisible();
  await button(page, 'Delete').click();
  await toastText(page, `IS-${spare.stock_no} deleted`);
  expect((await api.get<any[]>('/api/initial-stocks')).some((item) => item._id === spare._id)).toBe(false);
});
