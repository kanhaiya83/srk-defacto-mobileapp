import type { Page } from '@playwright/test';

import { masters, name, receive, stockUp, weighIn, type Masters } from './data';
import {
  button,
  choose,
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
let bold: string;

const tab = (page: Page, label: string | RegExp) => page.getByRole('tab', { name: label }).click();

test.beforeAll(async ({ playwright }) => {
  const { Api, apiLogin } = await import('./support');
  const request = await playwright.request.newContext();
  const api = new Api(request, await apiLogin(request));
  m = await masters(api);
  await stockUp(api, m);
  const stock = await api.get<any[]>(`/api/stock-ledger?commodity_id=${m.commodity._id}`);
  const boldEntry = stock.find((row) => (row.grade_id?._id ?? row.grade_id) === m.bold._id);
  bold = boldEntry.entry_no;
  // Thirty of the hundred bags are held by a pre-lot.
  await api.post('/api/pre-lots', {
    date: new Date().toISOString(),
    commodity_id: m.commodity._id,
    company_group_id: m.group._id,
    allocations: [{ stock_ledger_id: boldEntry._id, bags_allocated: 30, allocated_weight: 1500 }],
  });
  await receive(api, m, await weighIn(api, m));
  await request.dispose();
});

test('stock is counted by state, and filtered', async ({ page }) => {
  await signIn(page, '/operations/inventory');
  await button(page, 'Filters').click();
  await choose(page, 'Commodity', name('Zeera'));
  await button(page, 'Done').click();
  await button(page, 'Show 2 entries').click();

  const state = (label: string) => page.getByRole('radio', { name: new RegExp(`^${label}`) });
  await expect(state('Total stock')).toContainText('150 bags');
  await expect(state('Available')).toContainText('120 bags');
  await expect(state('For pre-lots')).toContainText('30 bags');
  await expect(state('For pre-lots')).toContainText('₹3,00,000');

  await state('For pre-lots').click();
  await expect(state('Total stock')).toContainText('150 bags');
  await expect(page.getByText(/for pre-lots in 1 entry/i)).toBeVisible();
  await expect(page.getByText(`#${bold}`, { exact: true })).toBeVisible();
  await state('For pre-lots').click();

  await search(page, 'mcq');
  await expect(page.getByText(`#${bold}`, { exact: true })).toBeHidden();
  await expect(state('Total stock')).toContainText('50 bags');
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
});

test('an entry shows where its bags are, its history and its memos', async ({ page }) => {
  await signIn(page, '/operations/inventory');
  await search(page, `${name('Zeera')} bold`);
  await page.getByRole('button', { name: new RegExp(`^#${bold}`) }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('30 bags')).toBeVisible();
  await expect(sheet.getByText('For pre-lots')).toBeVisible();
  await expect(sheet.getByText(/^OLD-/)).toBeVisible();
  await expectAccessible(page);

  await sheet.getByRole('tab', { name: 'History' }).click();
  await expect(sheet.getByText('Pre-lot allocation')).toBeVisible();
  await expect(sheet.getByText('−30 bags, −1,500 kg available')).toBeVisible();
  await sheet.getByRole('tab', { name: 'Memos' }).click();
  await expect(sheet.getByRole('button', { name: /^Add memo for/ }).first()).toBeVisible();
  await expectAccessible(page);
});

test('a reorder level warns, and weights can be shown in tonnes', async ({ page }) => {
  await signIn(page, '/operations/inventory');
  await button(page, 'Inventory settings').click();
  await tab(page, 'Tonnes');
  await field(page, name('Zeera')).fill('99999');
  await button(page, 'Save reorder levels').click();
  await toastText(page, 'Reorder levels saved');
  await expect(page.getByText('1 commodity is at or below the reorder level')).toBeVisible();
  await button(page, new RegExp(`^Show ${name('Zeera')}`)).click();
  await expect(page.getByText(/^low stock$/i).first()).toBeVisible();
  await expect(page.getByRole('radio', { name: /^Total stock/ })).toContainText('7.5');
  await expectAccessible(page);
  await page.reload();
  await expect(page.getByText('1 commodity is at or below the reorder level')).toBeVisible();
});

test('stock is added up by place and by kind', async ({ page }) => {
  await signIn(page, '/operations/inventory');
  await tab(page, 'By location');
  await page.getByPlaceholder('Search warehouse…').fill(name('Alpha'));
  await page.getByRole('button', { name: new RegExp(`^${name('Alpha')}\\. 150 bags`) }).click();
  await page.getByRole('button', { name: /row 1.*120 bags available/ }).click();
  await expect(page.getByText(`#${bold}`, { exact: true })).toBeVisible();
  await expectAccessible(page);

  await tab(page, 'Grouped');
  await page.getByPlaceholder('Search…').fill(name('Zeera'));
  await expect(page.getByText('120 bags, 6,000 kg')).toBeVisible();
  await expect(page.getByText('30 / 0 / 0')).toBeVisible();
  for (const by of ['Company', 'Grade', 'Location', 'Age']) {
    await page.getByRole('tab', { name: by, exact: true }).click();
    await expect(page.getByRole('heading', { name: `By ${by.toLowerCase()}`, exact: true })).toBeVisible();
  }
  await expectAccessible(page);

  await tab(page, 'By lot');
  await expect(page.getByText('Inward stock')).toBeVisible();
  await tab(page, 'Charts');
  await expect(page.getByText('Where the stock is')).toBeVisible();
  await expect(page.getByText('Bags and weight')).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
});

test('goods that have arrived are listed until they are stock', async ({ page }) => {
  await signIn(page, '/operations/inventory');
  await tab(page, /^Arriving/);
  await page.getByPlaceholder('Search GRN, vehicle, supplier…').fill(name('Zeera'));
  await expect(page.getByText('Bills not entered', { exact: false }).first()).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: /^GRN \d+/ }).click();
  await expect(page).toHaveURL(/inward-entry\/billing\//);
});

test('vendor and financial year reports open and export', async ({ page }) => {
  await signIn(page, '/operations/inventory');
  await tab(page, 'Vendors');
  await tab(page, /^Buyer entries/);
  await tab(page, /^Suppliers/);
  await expectAccessible(page);
  let file = page.waitForEvent('download');
  await button(page, 'Excel of the vendor report').click();
  expect((await file).suggestedFilename()).toMatch(/^vendor-report-.*\.xlsx$/);

  await tab(page, 'Financial year');
  await choose(page, 'Commodity', name('Zeera'));
  await expect(page.getByText('150 bags · 7,500 kg · ₹12,50,000.00')).toHaveCount(2);
  await expectAccessible(page);
  file = page.waitForEvent('download');
  await button(page, 'Excel of the financial year report').click();
  expect((await file).suggestedFilename()).toMatch(/^stock-FY-.*\.xlsx$/);

  await tab(page, 'Stock');
  file = page.waitForEvent('download');
  await button(page, 'Export the stock ledger').click();
  await button(page, 'CSV file').click();
  expect((await file).suggestedFilename()).toBe('stock-ledger.csv');
});
