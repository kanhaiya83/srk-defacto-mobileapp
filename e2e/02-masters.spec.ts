import {
  RUN,
  button,
  choose,
  dropdown,
  expect,
  expectAccessible,
  expectNoSidewaysScroll,
  field,
  signIn,
  test,
  toastText,
} from './support';

const name = (what: string) => `${what} ${RUN}`;

const MODULES = [
  'agent',
  'commodity',
  'grade',
  'item-rates',
  'weigh-bridge',
  'bag-type',
  'bag-type-config',
  'bag-grade',
  'company',
  'company-group',
  'machine',
  'source-location',
  'vendor',
  'vendor-bank',
  'warehouse-location',
];

test('commodity: add, refuse a blank name, warn before losing changes', async ({ page }) => {
  await signIn(page, '/masters/commodity');
  await button(page, 'Add commodity').click();
  await expect(field(page, 'Commodity name')).toBeVisible();
  await expectAccessible(page);
  await button(page, 'Add commodity').click();
  await expect(page.getByText('Commodity name is required').first()).toBeVisible();
  await field(page, 'Commodity name').fill(name('Jeera'));
  await button(page, 'Cancel').click();
  await expect(page.getByText('Discard unsaved changes?')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(field(page, 'Commodity name')).toHaveValue(name('Jeera'));
  await button(page, 'Add commodity').click();
  await toastText(page, 'Commodity added');
  await expect(page.getByText(name('Jeera'))).toBeVisible();
});

test('make default, pin, and start a new grade with them', async ({ page }) => {
  await signIn(page, '/masters/commodity');
  const menu = page.getByRole('button', { name: `Actions for ${name('Jeera')}` });
  await menu.click();
  await button(page, 'Make default').click();
  await toastText(page, new RegExp(`${name('Jeera')}” is now the default commodity`));
  await menu.click();
  await button(page, 'Pin').click();
  await toastText(page, /is pinned/);
  await expect(page.getByText('DEFAULT', { exact: true })).toHaveCount(1);
  await expect(page.getByText('PINNED', { exact: true }).first()).toBeVisible();

  await page.goto('/masters/grade/new');
  await expect(dropdown(page, 'Commodity')).toContainText(name('Jeera'));
  // Prefilling is not the user's change, so leaving asks nothing.
  await button(page, 'Cancel').click();
  await expect(page.getByText('Discard unsaved changes?')).toHaveCount(0);
});

test('grade: add its commodity on the way, then set its rate and clear it', async ({ page, api }) => {
  await signIn(page, '/masters/grade');
  await button(page, 'Add grade').click();
  await field(page, 'Grade name').fill(name('Green'));
  await button(page, 'Add commodity').click();
  await field(page, 'Commodity name').fill(name('Dhaniya'));
  await page.getByRole('dialog').getByRole('button', { name: 'Add commodity' }).click();
  await expect(dropdown(page, 'Commodity')).toContainText(name('Dhaniya'));
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await button(page, 'Add grade').click();
  await toastText(page, 'Grade added');
  await expect(page.getByText(name('Dhaniya')).first()).toBeVisible();

  const rate = async () =>
    (await api.get<{ grade_name: string; rate?: number }[]>('/api/grades')).find((g) => g.grade_name === name('Green'))
      ?.rate;
  await page.goto('/masters/item-rates');
  await page.getByText(name('Green')).click();
  await field(page, 'Rate').fill('125.5');
  await button(page, 'Save changes').click();
  await toastText(page, 'Rate updated');
  expect(await rate()).toBe(125.5);
  await page.getByText(name('Green')).click();
  await expect(field(page, 'Rate')).toHaveValue('125.5');
  await field(page, 'Rate').fill('');
  await button(page, 'Save changes').click();
  await expect(page.getByText('Not set').first()).toBeVisible();
  expect((await rate()) ?? null).toBeNull();
});

test('bag type configuration takes decimal weights', async ({ page, api }) => {
  await signIn(page, '/masters/bag-type-config/new');
  await button(page, 'Add bag type').click();
  await field(page, 'Bag type name').fill(name('Gunny'));
  await page.getByRole('dialog').getByRole('button', { name: 'Add bag type' }).click();
  await expect(dropdown(page, 'Bag type')).toContainText(name('Gunny'));
  await button(page, 'Add bag grade').click();
  await field(page, 'Title').fill(name('A'));
  await page.getByRole('dialog').getByRole('button', { name: 'Add bag grade' }).click();
  await expect(dropdown(page, 'Bag grade')).toContainText(name('A'));
  await field(page, 'Bag size').fill('50');
  await field(page, 'Bag weight (tare)').pressSequentially('0.125');
  await button(page, 'Add bag configuration').click();
  await toastText(page, 'Bag Config added');
  const configs = await api.get<{ bag_weight: number }[]>('/api/bag-type-configurations');
  expect(configs.at(-1)!.bag_weight).toBe(0.125);
});

test('company: slug from the name, numbers with a country code; group: one company, one group', async ({
  page,
  api,
}) => {
  await signIn(page, '/masters/company/new');
  await field(page, 'Company name').fill(name('Shyam Spices'));
  await expect(field(page, 'Slug')).toHaveValue(`SS${RUN[0]}`);
  await field(page, 'Office address').fill('Mandi Road');
  await page.getByLabel('Mobile 1', { exact: true }).fill('9876543210');
  await button(page, 'Add mobile').click();
  await page.getByRole('button', { name: /^Mobile 2 country code/ }).click();
  await page.getByLabel('Search options').fill('emirates');
  await page.getByRole('radio').first().click();
  await page.getByLabel('Mobile 2', { exact: true }).fill('501234567');
  await expectAccessible(page);
  await button(page, 'Add company').click();
  await toastText(page, 'Company added');
  const company = (await api.get<{ company_name: string; mobile_no: string[] }[]>('/api/companies')).find(
    (c) => c.company_name === name('Shyam Spices')
  )!;
  expect(company.mobile_no).toEqual(['+91 9876543210', '+971 501234567']);

  await page.goto('/masters/company-group/new');
  await field(page, 'Group name').fill(name('Group'));
  await choose(page, 'Companies', name('Shyam Spices'));
  await button(page, 'Done').click();
  await button(page, 'Add company group').click();
  await toastText(page, 'Company Group added');
  await page.goto('/masters/company-group/new');
  await dropdown(page, 'Companies').click();
  // A long list only draws the options near the top.
  await page.getByLabel('Search options').fill(name('Shyam Spices'));
  await expect(page.getByRole('checkbox', { name: new RegExp(name('Shyam Spices')) })).toBeDisabled();
  await expect(page.getByText('Already in another group').first()).toBeVisible();
});

test('vendor: add, read the details, edit, and hold its bank', async ({ page, api }) => {
  await signIn(page, '/masters/vendor/new');
  await page.getByRole('checkbox', { name: 'Seller' }).click();
  await field(page, 'Vendor name').fill(name('Kishan'));
  await choose(page, 'State', 'Rajasthan');
  await page.getByLabel('Contact 1 person').fill('Ramu');
  await page.getByLabel('Contact 1 mobile no', { exact: true }).fill('9876500000');
  await expectAccessible(page);
  await button(page, 'Add vendor').click();
  await toastText(page, 'Vendor added');
  const stored = (await api.get<{ vendor_name: string; state: string }[]>('/api/vendors')).find(
    (v) => v.vendor_name === name('Kishan')
  )!;
  expect(stored.state).toBe('Rajasthan');

  await page.getByRole('button', { name: `Actions for ${name('Kishan')}` }).click();
  await button(page, 'View details').click();
  await expect(page.getByRole('dialog').getByText('+91 9876500000')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByLabel('Contact 1 person')).toHaveValue('Ramu');
  await field(page, 'GST no').fill('08ABCDE1234F1Z5');
  await button(page, 'Save changes').click();
  await toastText(page, 'Vendor updated');
  // The form must open with what was just saved, not an earlier copy.
  await page.getByText(name('Kishan')).click();
  await expect(field(page, 'GST no')).toHaveValue('08ABCDE1234F1Z5');

  await page.goto('/masters/vendor-bank/new');
  await choose(page, 'Vendor', name('Kishan'));
  await button(page, 'Add bank detail').click();
  await expect(
    page.getByText('Bank accounts is required').or(page.getByText('Add at least one bank account')).first()
  ).toBeVisible();
  await page.getByLabel('Account 1 bank name').fill('SBI');
  await page.getByLabel('Account 1 account no').fill('1234567890');
  await button(page, 'Add bank detail').click();
  await toastText(page, 'Vendor Bank added');
  await expect(page.getByText('1234567890').first()).toBeVisible();

  // Still in use, so the server refuses and says why.
  await page.goto('/masters/vendor');
  await page.getByRole('button', { name: `Actions for ${name('Kishan')}` }).click();
  await button(page, 'Delete').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await toastText(page, /still used by 1 bank detail record/);
});

test('warehouse: every sub-location is named; an unused one can be deleted', async ({ page }) => {
  await signIn(page, '/masters/warehouse-location/new');
  await field(page, 'Location name').fill(name('Godown'));
  await page.getByLabel('Sub-location 1 name').fill('Bay 1');
  await button(page, 'Add sub-location').click();
  await button(page, 'Add warehouse location').click();
  await expect(page.getByText('All sub-locations must have a name').first()).toBeVisible();
  await page.getByLabel('Sub-location 2 name').fill('Bay 2');
  await button(page, 'Add warehouse location').click();
  await expect(page.getByText('Bay 1, Bay 2').first()).toBeVisible();
  await page.getByRole('button', { name: `Actions for ${name('Godown')}` }).click();
  await button(page, 'Delete').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await toastText(page, 'Warehouse deleted');
});

for (const module of MODULES) {
  test(`${module}: list and form read well on a phone`, async ({ page }) => {
    await signIn(page, `/masters/${module}`);
    await expect(page.getByRole('heading').first()).toBeVisible();
    await expect(page.getByLabel('Loading')).toHaveCount(0);
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
    if (module === 'item-rates') return;
    await page.goto(`/masters/${module}/new`);
    await expect(button(page, 'Cancel')).toBeVisible();
    await expectAccessible(page);
    await expectNoSidewaysScroll(page);
  });
}
