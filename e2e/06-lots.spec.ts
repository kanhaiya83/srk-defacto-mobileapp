import type { Page } from '@playwright/test';

import { emptyBags, masters, name, stockUp, type Masters } from './data';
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
let bold: string;
let mcq: string;
let preLot: any;
let lot: any;

test.beforeAll(async ({ playwright }) => {
  const { Api, apiLogin } = await import('./support');
  const request = await playwright.request.newContext();
  const api = new Api(request, await apiLogin(request));
  m = await masters(api);
  await stockUp(api, m);
  await emptyBags(api, m.jute60, 200);
  const stock = await api.get<any[]>(`/api/stock-ledger?commodity_id=${m.commodity._id}`);
  const entryOf = (grade: { _id: string }) =>
    stock.find((row) => (row.grade_id?._id ?? row.grade_id) === grade._id && row.source_type === 'INITIAL_STOCK')
      .entry_no;
  bold = entryOf(m.bold);
  mcq = entryOf(m.mcq);
  await request.dispose();
});

/** Takes bags from an entry of the stock list. */
async function take(page: Page, verb: string, entry: string, bags: string) {
  await button(page, new RegExp(`^${verb} from #${entry},`)).click();
  await field(page, 'Bags').fill(bags);
  await button(page, `${verb} bags`).click();
  await expect(button(page, `${verb} bags`)).toBeHidden();
}

test('set stock aside in a pre-lot', async ({ page, api }) => {
  await signIn(page, '/operations/prelot/form');
  await choose(page, 'Commodity', name('Zeera'));
  await choose(page, 'Company group', new RegExp(name('Traders')));
  await expect(page.getByText(`Old lot OLD-`).first()).toBeVisible();
  await expect(button(page, 'Create pre-lot')).toBeDisabled();

  await button(page, new RegExp(`^Add from #${bold},`)).click();
  await field(page, 'Bags').fill('101');
  await button(page, 'Add bags').click();
  await expect(page.getByText('Only 100 bags are left')).toBeVisible();
  await expectAccessible(page);
  await field(page, 'Bags').fill('40');
  await expect(field(page, 'Total weight')).toHaveValue(/^2,?000$/);
  await button(page, 'Add bags').click();
  await expect(page.getByText('60 of 100 bags · 3,000 kg')).toBeVisible();
  await take(page, 'Add', mcq, '10');

  await button(page, `Change #${mcq} · ${name('MCQ')}`).click();
  await button(page, 'Take all 50 bags').click();
  await button(page, 'Done').click();
  await expect(button(page, 'None left')).toBeDisabled();
  await button(page, `Remove #${mcq} · ${name('MCQ')}`).click();
  await expect(page.getByText('40 bags · 2,000 kg · ₹4,00,000').first()).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await button(page, 'Create pre-lot').click();
  await toastText(page, /^Pre-Lot #\d+ created$/);
  await expect(page.getByText('Not yet in a lot')).toBeVisible();
  await expectAccessible(page);
  preLot = (await api.get<any[]>('/api/pre-lots')).find((item) => page.url().includes(item._id));
  expect(preLot.allocations).toMatchObject([{ bags_allocated: 40, allocated_weight: 2000 }]);
});

test('add to a pre-lot, change its details, and not lose unsaved changes', async ({ page, api }) => {
  await signIn(page, `/operations/prelot/form?id=${preLot._id}`);
  await expect(page.getByText('Pre-lot total: 40 bags')).toBeVisible();
  await expect(button(page, 'Save additions')).toBeDisabled();
  await take(page, 'Add', mcq, '20');
  await expect(page.getByText('Adding 20 bags · 1,000 kg')).toBeVisible();

  await page.getByRole('tab', { name: 'Remove stock' }).click();
  await expect(page.getByText('Discard unsaved changes?')).toBeVisible();
  await button(page, 'Cancel').click();
  await button(page, 'Save additions').click();
  await toastText(page, `Added 20 bags to Pre-Lot #${preLot.prelot_no}`);
  await expect(page.getByText('Pre-lot total: 60 bags')).toBeVisible();

  await page.getByRole('tab', { name: 'Edit details' }).click();
  await field(page, 'Remarks').fill('For Sortex');
  await expectAccessible(page);
  await button(page, 'Save details').click();
  await toastText(page, `Pre-Lot #${preLot.prelot_no} details saved`);

  const saved = await api.get<any>(`/api/pre-lots/${preLot._id}`);
  expect(saved.remarks).toBe('For Sortex');
  expect(saved.allocations.map((row: any) => row.bags_allocated)).toEqual([40, 20]);
  expect(saved.allocations[0]._id).toBe(preLot.allocations[0]._id);
});

test('make a lot, topping up its pre-lot on the way', async ({ page, api }) => {
  await signIn(page, '/operations/prelot');
  await search(page, `#${bold}`);
  await button(page, `Actions for Pre-Lot #${preLot.prelot_no}`).click();
  await button(page, 'Create lot').click();
  await expect(page.getByText(`In Pre-Lot #${preLot.prelot_no}`)).toBeVisible();

  await button(page, new RegExp(`^Add stock to Pre-Lot #${preLot.prelot_no}`)).click();
  await take(page, 'Add', bold, '10');
  await toastText(page, `10 bags of #${bold} added to Pre-Lot #${preLot.prelot_no}`);
  await expect(page.getByText('50 of 50 bags · 2,500 kg')).toBeVisible();
  await button(page, new RegExp(`^Add stock to Pre-Lot #${preLot.prelot_no}`)).click();

  await take(page, 'Consume', bold, '30');
  await button(page, 'Create lot').click();
  await toastText(page, 'Select a machine');
  await choose(page, 'Machine', name('Sortex'));
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, 'Create lot').click();
  await toastText(page, /^Lot #.+ created$/);
  await expect(page.getByText('Lot inputs: 30 bags')).toBeVisible();

  const id = new URL(page.url()).searchParams.get('id');
  lot = await api.get<any>(`/api/lots/${id}`);
  expect(lot).toMatchObject({ total_input_bags: 30, total_input_weight: 1500, total_input_amount: 300000 });
});

test('work on a lot: consume, top up, reduce, details', async ({ page, api }) => {
  await signIn(page, `/operations/lot/form?id=${lot._id}`);
  await take(page, 'Consume', mcq, '10');
  await button(page, 'Save consumption').click();
  await toastText(page, `Consumed 10 bags into Lot #${lot.lot_no}`);
  await expect(page.getByText('Lot inputs: 40 bags')).toBeVisible();

  await page.getByRole('tab', { name: 'Add to pre-lot' }).click();
  await take(page, 'Add', bold, '5');
  await expectAccessible(page);
  await button(page, 'Save to pre-lot').click();
  await toastText(page, `Added 5 bags to Pre-Lot #${preLot.prelot_no}`);

  await page.getByRole('tab', { name: 'Remove', exact: true }).click();
  await button(page, `Reduce #${bold} · ${name('Bold')}`).click();
  await field(page, 'Bags').fill('20');
  await button(page, 'Done').click();
  await expect(page.getByText('Was 30 bags, 1,500 kg')).toBeVisible();
  await button(page, `Remove #${mcq} · ${name('MCQ')}`).click();
  await expect(page.getByText('Will be deleted')).toBeVisible();
  await expect(page.getByText('Removing 20 bags · 1,000 kg · 1 deleted · 1 reduced')).toBeVisible();
  await expectAccessible(page);
  await button(page, `Keep #${mcq} · ${name('MCQ')}`).click();
  await button(page, 'Save removals').click();
  await toastText(page, `Removed 10 bags from Lot #${lot.lot_no}`);

  await page.getByRole('tab', { name: 'Details' }).click();
  await expect(dropdown(page, 'Machine')).toContainText(name('Sortex'));
  await field(page, 'Remarks').fill('Second pass');
  await button(page, 'Save details').click();
  await toastText(page, `Lot #${lot.lot_no} details saved`);
  await button(page, /^Lot history/).click();
  await expect(page.getByText('30 → 20 bags · 1,500 → 1,000 kg')).toBeVisible();
  await expectAccessible(page);

  lot = await api.get<any>(`/api/lots/${lot._id}`);
  expect(lot).toMatchObject({ remarks: 'Second pass', total_input_bags: 30, total_input_amount: 250000 });
});

test('bags that a lot used have to stay in the pre-lot', async ({ page, api }) => {
  await signIn(page, `/operations/prelot/form?id=${preLot._id}`);
  await page.getByRole('tab', { name: 'Remove stock' }).click();
  // Entry `mcq` has 20 bags here, of which the lot uses 10.
  await expect(page.getByText('Lots have used 10 bags of this entry')).toBeVisible();
  await expect(button(page, new RegExp(`^#${mcq}.+cannot be removed`))).toBeDisabled();
  await button(page, `Reduce #${mcq} · ${name('MCQ')}`).click();
  await field(page, 'Bags').fill('9');
  await button(page, 'Done').click();
  await expect(page.getByText('Lots have used this entry: keep at least 10 bags')).toBeVisible();
  await expectAccessible(page);
  await field(page, 'Bags').fill('15');
  await button(page, 'Done').click();
  await button(page, 'Save removals').click();
  await toastText(page, `Removed 5 bags from Pre-Lot #${preLot.prelot_no}`);
  const saved = await api.get<any>(`/api/pre-lots/${preLot._id}`);
  expect(saved.allocations.reduce((sum: number, row: any) => sum + row.bags_allocated, 0)).toBe(70);
});

test('a machine locked by a lot cannot be chosen for another', async ({ page }) => {
  await signIn(page, `/operations/lot/form?prelotId=${preLot._id}`);
  await dropdown(page, 'Machine').click();
  await expect(page.getByRole('radio', { name: new RegExp(name('Sortex')) })).toBeDisabled();
});

test('record what came out, price it, and complete the lot', async ({ page, api }) => {
  await signIn(page, '/operations/lot-output');
  await search(page, `#${lot.lot_no}`);
  await button(page, new RegExp(`^Lot #${lot.lot_no}`)).click();
  await expect(page.getByText('No outputs yet.')).toBeVisible();
  await expect(button(page, 'Mark complete')).toBeDisabled();
  await expect(button(page, /^Adjust/)).toBeDisabled();

  const add = async (grade: string, bags: string) => {
    await button(page, 'Add output').click();
    await choose(page, 'Grade', name(grade));
    await choose(page, 'Bag type', name('Jute'));
    await choose(page, 'Bag configuration', /60/);
    await field(page, 'Bags').fill(bags);
    await field(page, 'Kg per bag').fill('60');
    await choose(page, 'Warehouse', new RegExp(name('Beta')));
    await choose(page, 'Sub-location', 'Beta row 1');
  };
  await add('Bold', '20');
  await expectAccessible(page);
  await button(page, 'Save output').click();
  await toastText(page, 'Output added');
  await expect(page.getByText('20 bags · 1,200 kg', { exact: true })).toBeVisible();
  await add('MCQ', '6');
  await button(page, 'Save output').click();
  await expect(button(page, `Edit output ${name('MCQ')}, 6 bags`)).toBeVisible();

  await button(page, `Edit output ${name('MCQ')}, 6 bags`).click();
  await field(page, 'Bags').fill('4');
  await button(page, 'Save changes').click();
  await expect(button(page, `Edit output ${name('MCQ')}, 4 bags`)).toBeVisible();

  await field(page, 'Waste bags').fill('2');
  await button(page, 'Save waste bags').click();
  await toastText(page, 'Waste saved');

  await button(page, `Change the rate of ${name('MCQ')}`).click();
  await field(page, 'Rate per kg').fill('100');
  await expect(page.getByText('₹24,000').last()).toBeVisible();
  await button(page, 'Save rate').click();
  await toastText(page, 'Rate saved');
  await expect(page.getByText(/The output amount is/)).toBeVisible();
  await button(page, /^Adjust/).click();
  await toastText(page, 'Priced the heaviest grade to match the input');
  await expect(page.getByText(/The output amount is/)).toBeHidden();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  lot = await api.get<any>(`/api/lots/${lot._id}`);
  expect(lot).toMatchObject({ waste_bags: 2, total_output_bags: 24, total_output_weight: 1440 });
  expect(lot.outputs.map((output: any) => output.total_amount)).toEqual([226000, 24000]);

  await button(page, 'Mark complete').click();
  await button(page, 'Complete lot').click();
  await toastText(page, `Lot #${lot.lot_no} is complete`);
  await expect.poll(async () => (await api.get<any>(`/api/lots/${lot._id}`)).is_complete).toBe(true);
});

test('a completed lot is only for reading', async ({ page }) => {
  await signIn(page, `/operations/lot-output/${lot._id}`);
  await expect(page.getByText('COMPLETED').first()).toBeVisible();
  await expect(button(page, 'Add output')).toBeHidden();
  await expect(button(page, 'Mark complete')).toBeHidden();
  await button(page, /^Inputs \(2\)/).click();
  await expect(page.getByText(`#${mcq} · ${name('MCQ')}`)).toBeVisible();
  await expectAccessible(page);

  await page.goto(`/operations/lot/form?id=${lot._id}`);
  await expect(page.getByText(`Lot #${lot.lot_no}`, { exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Consume' })).toBeHidden();
  await expect(page.getByText(`#${bold} · ${name('Bold')}`)).toBeVisible();
  await expectAccessible(page);

  await page.goto('/operations/lot');
  await search(page, `#${lot.lot_no}`);
  await expect(page.getByText('96.0% yield by weight', { exact: false })).toBeVisible();
  await expectAccessible(page);
  await button(page, `Actions for Lot #${lot.lot_no}`).click();
  await expect(button(page, /^Delete/)).toBeDisabled();
});
