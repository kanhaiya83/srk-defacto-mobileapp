import { masters, name, stockUp, type Masters } from './data';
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
let order: any;
let preOutward: any;

const refOf = (what: string) => `${what}-${RUN}`;

test.beforeAll(async ({ playwright }) => {
  const { Api, apiLogin } = await import('./support');
  const request = await playwright.request.newContext();
  const api = new Api(request, await apiLogin(request));
  m = await masters(api);
  stock = await stockUp(api, m, { lot_ref: refOf('ORDER') });
  await request.dispose();
});

const entry = (line: 1 | 2) => `IS-${stock.stock_no}-${line}`;

test('take a sale order', async ({ page, api }) => {
  await signIn(page, '/operations/saleorder/form');
  await choose(page, 'Buyer', name('Buyer'));
  await choose(page, 'Commodity', name('Zeera'));
  await choose(page, 'Grade', name('Bold'));
  await field(page, 'Bags').fill('60');
  await button(page, 'Create order').click();
  await toastText(page, 'Enter the weight');
  await expectAccessible(page);
  await field(page, 'Weight').fill('3000');
  await field(page, 'Rate').fill('320');

  await button(page, 'Another item').click();
  await choose(page, 'Commodity', name('Zeera'));
  await choose(page, 'Grade', name('Bold'));
  await button(page, 'Create order').click();
  await toastText(page, 'This grade is already on the order');
  await choose(page, 'Grade', name('MCQ'));
  await field(page, 'Bags').fill('20');
  await field(page, 'Weight').fill('1000');
  await field(page, 'Rate').fill('290');
  await expect(page.getByText('₹12,50,000').first()).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, 'Create order').click();
  await toastText(page, /^Sale order #\d+ created$/);

  const orders = await api.get<any[]>('/api/sale-orders');
  order = orders.find((item) => item.vendor_id?._id === m.buyer._id);
  expect(order.orders).toMatchObject([
    { bags: 60, total_weight: 3000, rate: 320 },
    { bags: 20, total_weight: 1000, rate: 290 },
  ]);
  await search(page, name('Buyer'));
  await expect(page.getByText(`Order #${order.order_no}`, { exact: true })).toBeVisible();
  await expect(page.getByText('80 bags, 4,000 kg')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
});

test('change an order, which cannot be completed before anything is sent', async ({ page, api }) => {
  await signIn(page, '/operations/saleorder');
  await search(page, name('Buyer'));
  await button(page, `Actions for Order #${order.order_no}`).click();
  await expect(page.getByText('At least one outward must be sent')).toBeVisible();
  await button(page, 'Edit').click();
  await expect(page.getByRole('switch', { name: 'Completed' })).toBeDisabled();
  await page.getByRole('button', { name: new RegExp(name('MCQ')) }).click();
  await field(page, 'Rate').fill('295');
  await button(page, 'Go back').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await button(page, 'Save changes').click();
  await toastText(page, `Sale order #${order.order_no} updated`);
  expect((await api.get<any>(`/api/sale-orders/${order._id}`)).orders[1].rate).toBe(295);
});

test('reserve stock for the order', async ({ page }) => {
  await signIn(page, `/operations/saleorder/${order._id}`);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, 'Reserve stock').click();
  await expect(page.getByText(`Ordered 60 bags · 3,000 kg`)).toBeVisible();
  await choose(page, 'Company group', new RegExp(name('Traders')));
  await button(page, 'Create pre-outward').click();
  await toastText(page, 'Add stock first');

  await search(page, refOf('ORDER'));
  await button(page, new RegExp(`^Add from #${entry(1)},`)).click();
  await field(page, 'Bags').fill('60');
  await expectAccessible(page);
  await button(page, 'Add bags').click();
  await expect(page.getByText('Picked 60 bags · 3,000 kg · All bags')).toBeVisible();
  await button(page, new RegExp(`^Add from #${entry(2)},`)).click();
  await field(page, 'Bags').fill('15');
  await button(page, 'Add bags').click();
  await expect(page.getByText('Picked 15 bags · 750 kg · 5 bags short')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, 'Create pre-outward').click();
  await toastText(page, /^Pre-Outward #\d+ created$/);
  await expect(page.getByText('75 bags to send')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
});

test('what was sent stays reserved', async ({ page, api }) => {
  const all = await api.get<any[]>('/api/pre-outwards');
  preOutward = all.find((item) => item.sale_order_id?._id === order._id);
  const bold = preOutward.allocations.find((row: any) => row.entry_no === entry(1));
  await api.post('/api/outwards', {
    date: new Date().toISOString(),
    preoutward_id: preOutward._id,
    dispatches: [{ stock_ledger_id: bold.stock_ledger_id._id, bags_dispatched: 40, dispatched_weight: 2000 }],
  });

  await signIn(page, `/operations/preoutward/form?id=${preOutward._id}`);
  await expect(page.getByText('Outwards have sent 40 bags of this entry')).toBeVisible();
  await expect(button(page, new RegExp(`${entry(1)}.*cannot be removed, outwards have sent it`))).toBeDisabled();
  await button(page, new RegExp(`^Change #${entry(1)}`)).click();
  await field(page, 'Bags').fill('30');
  await button(page, 'Done').click();
  await expect(page.getByText('Outwards have sent this entry: keep at least 40 bags')).toBeVisible();
  await field(page, 'Bags').fill('50');
  await button(page, 'Done').click();
  await button(page, 'Save changes').click();
  await toastText(page, `Pre-Outward #${preOutward.preout_no} updated`);
  const saved = await api.get<any>(`/api/pre-outwards/${preOutward._id}`);
  expect(saved).toMatchObject({ total_bags_allocated: 65, total_bags_dispatched: 40, total_bags_remaining: 25 });
});

test('release what was not sent', async ({ page, api }) => {
  await signIn(page, '/operations/preoutward');
  await search(page, name('Traders'));
  await expect(page.getByText('25 bags to send')).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await button(page, `Actions for Pre-Outward #${preOutward.preout_no}`).click();
  await expect(page.getByText('Locked — bags have already been sent')).toBeVisible();
  await button(page, 'Release unsent bags').click();
  await expect(page.getByText(/has 25 bags that were not sent/)).toBeVisible();
  await expectAccessible(page);
  await button(page, 'Release bags').click();
  await toastText(page, 'Unsent bags released');
  expect(await api.get<any>(`/api/pre-outwards/${preOutward._id}`)).toMatchObject({ total_bags_allocated: 40 });
});

test('complete the order, and reopen it', async ({ page }) => {
  await signIn(page, `/operations/saleorder/${order._id}`);
  await button(page, 'Mark completed').click();
  await expect(page.getByText(/no longer be offered/)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark completed' }).click();
  await toastText(page, `Sale order #${order.order_no} completed`);
  await button(page, 'Edit sale order').click();
  await expect(page.getByText('The items of a completed order are fixed')).toBeVisible();
  await expectAccessible(page);
  await button(page, 'Go back').click();
  await button(page, 'Reopen order').click();
  await button(page, 'Reopen').click();
  await toastText(page, `Sale order #${order.order_no} reopened`);
});
