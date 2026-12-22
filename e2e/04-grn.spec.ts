import { masters, name, weighIn, type Masters } from './data';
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
let wbi: any;
let grnId: string;

test.beforeAll(async ({ playwright }) => {
  const { Api, apiLogin } = await import('./support');
  const request = await playwright.request.newContext();
  const api = new Api(request, await apiLogin(request));
  m = await masters(api);
  wbi = await weighIn(api, m);
  await request.dispose();
});

test('receive a truck in two entries, with a photo for one grade', async ({ page, api }) => {
  await signIn(page, '/operations/grn');
  await button(page, 'New GRN').click();
  const picker = page.getByRole('dialog', { name: 'Select a WBI' });
  await expectAccessible(page);
  await search(page, name('Unjha'));
  await picker.getByRole('button', { name: new RegExp(`^WBI ${wbi.wbi_id}, 100 bags`) }).click();

  // One commodity on the truck, so it is filled in and fixed.
  await expect(dropdown(page, 'Commodity')).toBeDisabled();
  await expect(dropdown(page, 'Commodity')).toHaveAccessibleName(new RegExp(name('Zeera')));

  await button(page, 'Create GRN').click();
  await expect(page.getByText('Choose the grade').first()).toBeVisible();
  await choose(page, 'Grade', name('Bold'));
  await choose(page, 'Bag type', name('Jute'));
  await choose(page, 'Bag configuration', `${name('Jute')}-${name('Premium')}-50kg`);
  await field(page, 'Number of bags').fill('60');
  await choose(page, 'Location', name('Alpha'));
  await choose(page, 'Sub-location', 'Alpha row 1');
  await page.getByRole('checkbox', { name: 'Sample collected' }).click();
  await page.getByRole('button', { name: /^Add memo for Bold/ }).click();
  await button(page, 'Take photo').click();
  await button(page, 'Take photo').click();
  await button(page, 'Save').click();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await button(page, 'Add entry').click();
  await choose(page, 'Grade', name('MCQ'));
  await choose(page, 'Bag type', name('Jute'));
  await choose(page, 'Bag configuration', `${name('Jute')}-${name('Premium')}-60kg`);
  await field(page, 'Number of bags').fill('50');
  await expect(page.getByLabel('WBI bags 100, Used 110, Remaining -10')).toBeVisible();
  await button(page, 'Create GRN').click();
  await toastText(page, 'The entries use 10 more bags than the WBI has');
  await field(page, 'Number of bags').fill('30');
  await choose(page, 'Location', name('Alpha'));
  await choose(page, 'Sub-location', 'Alpha row 2');
  await button(page, 'Create GRN').click();
  await toastText(page, 'Say why no sample was collected');
  await field(page, 'Why no sample was collected').fill('Sampler broken');
  await button(page, 'Create GRN').click();
  await toastText(page, /^GRN \d+ created$/);

  const grn = (await api.get<any[]>('/api/generate-grn-entries')).find((item) => item.wbi_id === wbi.wbi_id);
  grnId = grn._id;
  expect(grn.entries.map((line: any) => [line.grade_id, line.bag_type_id, line.bags_used])).toEqual([
    [m.bold._id, m.jute50._id, 60],
    [m.mcq._id, m.jute60._id, 30],
  ]);
  await expect(async () => {
    const { memos } = await api.get<any>(`/api/memos?scope_type=GRN&scope_id=${grnId}`);
    expect(memos.map((memo: any) => [memo.kind, memo.grade_id])).toEqual([['PHOTO', m.bold._id]]);
  }).toPass();
});

test('the list shows what is short, and prints a GRN with the right figures', async ({ page, api }) => {
  const grn = await api.get<any>(`/api/generate-grn-entries/${grnId}`);
  await signIn(page, '/operations/grn');
  await search(page, name('Bold'));
  await expect(page.getByText('10 BAGS SHORT')).toBeVisible();
  await page
    .getByRole('radio', { name: /^Complete/ })
    .or(page.getByRole('tab', { name: /^Complete/ }))
    .click();
  await expect(page.getByText(`GRN ${grn.grn_id}`, { exact: true })).toHaveCount(0);
  await page
    .getByRole('radio', { name: /^All/ })
    .or(page.getByRole('tab', { name: /^All/ }))
    .click();
  await expectAccessible(page);

  await page.getByRole('button', { name: `Actions for GRN ${grn.grn_id}` }).click();
  await button(page, 'Print').click();
  const paper = page.frameLocator('#print-frame');
  await expect(paper.getByText('GOODS RECEIPT NOTE')).toBeVisible();
  await expect(paper.getByRole('row', { name: new RegExp(`${name('Bold')}.*60.*Collected`) })).toBeAttached();
  // 5,000 kg net, less 60 bags of 0.9 kg and 30 of 1 kg.
  await expect(paper.getByRole('row', { name: 'Kata net 4,916.00' })).toBeAttached();
});

test('fill in the bags that were short', async ({ page, api }) => {
  await signIn(page, `/operations/grn/${grnId}`);
  await expect(page.getByText('10 BAGS SHORT')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Open photo/ })).toBeVisible();
  await expectAccessible(page);
  await button(page, 'Edit GRN').click();
  await page.getByRole('button', { name: /^Entry 2, / }).click();
  await field(page, 'Number of bags').fill('40');
  await button(page, 'Save changes').click();
  await toastText(page, /updated$/);
  await expect(page.getByText('COMPLETE')).toBeVisible();
  const grn = await api.get<any>(`/api/generate-grn-entries/${grnId}`);
  expect(grn.entries.map((line: any) => line.bags_used)).toEqual([60, 40]);
});

test('leaving a changed GRN asks first', async ({ page }) => {
  await signIn(page, `/operations/grn/form?id=${grnId}`);
  await field(page, 'Remarks').fill('Wet bags');
  await button(page, 'Cancel').click();
  await expect(page.getByRole('dialog').getByText('Discard unsaved changes?')).toBeVisible();
  await button(page, 'Discard changes').click();
  await expect(field(page, 'Remarks')).toHaveCount(0);
});

test('a weigh-in with a GRN is locked', async ({ page }) => {
  await signIn(page, `/operations/wbi/form?id=${wbi._id}`);
  await expect(page.getByText('This entry cannot be changed')).toBeVisible();
});
