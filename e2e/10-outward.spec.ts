import { readFileSync } from 'node:fs';

import * as XLSX from 'xlsx-js-style';

import { masters, name, reserve, type Masters } from './data';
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
let made: Awaited<ReturnType<typeof reserve>>;
let outward: any;
let wbo: any;

const slip = `SL-${RUN}`;

test.beforeAll(async ({ playwright }) => {
  const { Api, apiLogin } = await import('./support');
  const request = await playwright.request.newContext();
  const api = new Api(request, await apiLogin(request));
  m = await masters(api);
  made = await reserve(api, m, `OUT-${RUN}`);
  await request.dispose();
});

test('weigh an empty truck', async ({ page, api }) => {
  await signIn(page, '/operations/wbo-empty');
  await button(page, 'Weigh empty').click();
  await button(page, 'Create entry').click();
  await toastText(page, 'Slip number is required');
  await field(page, 'Slip number').fill(slip);
  await field(page, 'Empty weight').fill('3000');
  await field(page, 'Vehicle no').fill('12');
  await button(page, 'Create entry').click();
  await toastText(page, /This is not a vehicle number/);
  await field(page, 'Vehicle no').fill('rj19gk7259');
  await field(page, 'Driver name').fill('Suresh');
  await button(page, /^Add memo for/).click();
  await button(page, 'Write a note').click();
  await field(page, 'Note').fill('Clean truck');
  await button(page, 'Save note').click();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, 'Create entry').click();
  await toastText(page, /^WBO \d+ created$/);

  wbo = (await api.get<any[]>('/api/outward-weigh-bridge-entries')).find((entry) => entry.slip_number === slip);
  expect(wbo).toMatchObject({ vehicle_no: 'RJ-19-GK-7259', empty_weight: 3000, driver_name: 'Suresh' });
  await search(page, slip);
  await expect(page.getByText(/^awaiting load$/i).first()).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
});

test('send stock from a pre-outward', async ({ page, api }) => {
  await signIn(page, '/operations/outward/form');
  await expect(page.getByText('Choose a pre-outward to see its stock.')).toBeVisible();
  await button(page, 'Create outward').click();
  await toastText(page, 'Choose a pre-outward');
  await choose(page, 'Pre-outward', new RegExp(`^#${made.preOutward.preout_no} · `));
  await expect(page.getByText('Ordered 60 bags · 3,000 kg')).toBeVisible();

  await button(page, new RegExp(`^Add from #${made.bold.entry_no},`)).click();
  await field(page, 'Bags').fill('60');
  await button(page, 'Add bags').click();
  await button(page, new RegExp(`^Add from #${made.mcq.entry_no},`)).click();
  await field(page, 'Bags').fill('20');
  await expectAccessible(page);
  await button(page, 'Add bags').click();

  // Stock of the whole group is sent by one of its companies.
  await button(page, 'Create outward').click();
  await toastText(page, `#${made.mcq.entry_no}: choose the company that sends it`);
  await expectAccessible(page);
  await choose(page, `Company for #${made.mcq.entry_no}`, name('Beta Traders'));
  await field(page, 'Remarks').fill('First truck');
  await field(page, `Remarks for #${made.mcq.entry_no}`).fill('Top layer');
  await expect(page.getByText('80', { exact: true }).last()).toBeVisible();
  await expectNoSidewaysScroll(page);
  await button(page, 'Create outward').click();
  await toastText(page, /^Outward #\d+ created$/);

  outward = (await api.get<any[]>('/api/outwards')).find((item) => item.vendor_id?._id === m.buyer._id);
  expect(outward).toMatchObject({ total_bags: 80, total_weight: 4000, remarks: 'First truck | Top layer' });
  await expect(page.getByText(`${name('Alpha Traders')}, ${name('Beta Traders')}`)).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
});

test('change an outward', async ({ page, api }) => {
  await signIn(page, `/operations/outward/${outward._id}`);
  await button(page, 'Edit outward').click();
  await button(page, new RegExp(`^Change #${made.mcq.entry_no}`)).click();
  await field(page, 'Bags').fill('51');
  await button(page, 'Done').click();
  await expect(page.getByText('Only 50 bags are left')).toBeVisible();
  await field(page, 'Bags').fill('30');
  await button(page, 'Done').click();
  await expect(page.getByRole('checkbox', { name: /Complete sale order/ })).not.toBeChecked();
  await expectAccessible(page);
  await button(page, 'Save changes').click();
  await toastText(page, `Outward #${outward.outward_no} updated`);
  const saved = await api.get<any>(`/api/outwards/${outward._id}`);
  expect(saved).toMatchObject({ total_bags: 90, total_weight: 4500 });
  expect(saved.dispatches[1].company_id?._id ?? saved.dispatches[1].company_id).toBe(m.company2._id);
});

test('bill it, in two bills', async ({ page, api }) => {
  await signIn(page, `/operations/outward/${outward._id}`);
  await button(page, 'Add bill').click();
  await expect(field(page, 'Bill weight')).toHaveValue('4500');
  await choose(page, 'Company', name('Alpha Traders'));
  await field(page, 'Bill no').fill(`S1-${RUN}`);
  await field(page, 'Bags').fill('91');
  await button(page, 'Add bill').click();
  await toastText(page, 'Only 90 bags of this outward are left to bill');
  await field(page, 'Bags').fill('60');
  await field(page, 'Bill weight').fill('3000');
  await field(page, 'Rate').fill('300');
  await button(page, /^Expenses/).click();
  await field(page, 'Labour').fill('1000');
  await field(page, 'Discount').fill('50');
  // (9,00,000 + 1,000) + 5% - 50, for a buyer in Rajasthan.
  await expect(page.getByText('CGST', { exact: true })).toBeVisible();
  await expect(page.getByText('₹9,46,000.00')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, 'Add bill').click();
  await toastText(page, `Bill S1-${RUN} added`);

  await expect(page.getByText('30 of 90 bags not billed')).toBeVisible();
  await button(page, 'Add bill').click();
  await expect(field(page, 'Bags')).toHaveValue('30');
  await choose(page, 'Company', name('Alpha Traders'));
  await field(page, 'Bill no').fill(`S1-${RUN}`);
  await field(page, 'Rate').fill('280');
  await button(page, 'Add bill').click();
  await toastText(page, /already used by this company/);
  await field(page, 'Bill no').fill(`S2-${RUN}`);
  await button(page, 'Add bill').click();
  await toastText(page, `Bill S2-${RUN} added`);
  await expect(page.getByText('0 of 90 bags not billed')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  const bills = await api.get<any[]>(`/api/outward-bill-entries?outward_id=${outward._id}`);
  expect(bills.find((bill) => bill.bill_no === `S1-${RUN}`)).toMatchObject({
    total_bags: 60,
    amount: 900000,
    cgst: 22525,
    net_amount: 946000,
  });
});

test('read, change and delete a bill', async ({ page, api }) => {
  await signIn(page, `/operations/outward/${outward._id}`);
  await page.getByRole('button', { name: new RegExp(`^Bill S1-${RUN}`) }).click();
  await expect(page.getByText('₹1,000.00')).toBeVisible();
  await expectAccessible(page);
  await button(page, 'Close').click();
  await button(page, `Actions for Bill S2-${RUN}`).click();
  await button(page, 'Edit').click();
  await field(page, 'Remarks').fill('Checked');
  await button(page, 'Save changes').click();
  await toastText(page, `Bill S2-${RUN} updated`);
  await button(page, `Actions for Bill S2-${RUN}`).click();
  await button(page, 'Delete').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await toastText(page, `Bill S2-${RUN} deleted`);
  expect(await api.get<any[]>(`/api/outward-bill-entries?outward_id=${outward._id}`)).toHaveLength(1);
});

test('weigh the loaded truck, which locks the outward', async ({ page, api }) => {
  await signIn(page, '/operations/wbo-loaded');
  await search(page, slip);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, `Record loaded weight of WBO ${wbo.wbo_id}`).click();
  await button(page, 'Save loaded weight').click();
  await toastText(page, 'Choose the outward');
  await choose(page, 'Outward', new RegExp(`^#${outward.outward_no} · `));
  await field(page, 'Loaded weight').fill('2900');
  await button(page, 'Save loaded weight').click();
  await toastText(page, /more than the empty weight/);
  await field(page, 'Loaded weight').fill('7590');
  await expect(page.getByText('Net weight 4,590 kg')).toBeVisible();
  await expectAccessible(page);
  await button(page, 'Save loaded weight').click();
  await toastText(page, `WBO ${wbo.wbo_id} updated`);
  expect(await api.get<any>(`/api/outward-weigh-bridge-entries/${wbo._id}`)).toMatchObject({ net_weight: 4590 });

  await signIn(page, `/operations/wbo/${wbo._id}`);
  await expect(page.getByText(/^dispatched$/i)).toBeVisible();
  await expect(page.getByText('Clean truck')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, 'Open the outward').click();
  await expect(page.getByText(/Locked — a weigh bridge entry is linked/)).toBeVisible();
  await expect(button(page, 'Edit outward')).toHaveCount(0);
});

test('find it in the list, locked', async ({ page }) => {
  await signIn(page, '/operations/outward');
  await search(page, name('Buyer'));
  await expect(page.getByText('RJ-19-GK-7259')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, `Actions for Outward #${outward.outward_no}`).click();
  await expect(page.getByText('Locked — a weigh bridge entry is linked to this outward')).toHaveCount(2);
  await signIn(page, `/operations/outward/form?id=${outward._id}`);
  await expect(page.getByText('This outward cannot be changed')).toBeVisible();
});

test('the outward challan report adds up and exports', async ({ page }) => {
  await signIn(page, '/operations/outward-challan-report');
  await search(page, `S1-${RUN}`);
  await expect(page.getByText('₹9,46,000.00')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await page.getByRole('button', { name: new RegExp(`^Outward #${outward.outward_no}`) }).click();

  // 60 bags at 200 and 30 at 100 a kg; one bill of 9,01,000 before GST, less 50.
  await expect(page.getByText('₹1,50,950.00')).toBeVisible();
  await expect(page.getByText('4,590 kg').last()).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, `Full details of bill S1-${RUN}`).click();
  await expect(page.getByText('Labour', { exact: true })).toBeVisible();
  await button(page, 'Close').click();

  await button(page, 'Export to Excel').click();
  await expectAccessible(page);
  const download = page.waitForEvent('download');
  await button(page, 'All four in one file').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`outward-${outward.outward_no}.xlsx`);
  const book = XLSX.read(readFileSync(await file.path()));
  expect(book.SheetNames).toEqual(['Bill summary', 'Dispatch-wise', 'Export report', 'Outward summary (final)']);
});

test('complete the order with the last dispatch', async ({ page, api }) => {
  await signIn(page, `/operations/preoutward/${made.preOutward._id}`);
  await button(page, 'Create outward').click();
  await button(page, new RegExp(`^Add from #${made.mcq.entry_no},`)).click();
  await field(page, 'Bags').fill('20');
  await button(page, 'Add bags').click();
  await choose(page, `Company for #${made.mcq.entry_no}`, name('Alpha Traders'));
  await page.getByRole('checkbox', { name: /Complete sale order/ }).click();
  await button(page, 'Create outward').click();
  await toastText(page, /^Outward #\d+ created$/);
  expect((await api.get<any>(`/api/sale-orders/${made.order._id}`)).is_completed).toBe(true);
});
