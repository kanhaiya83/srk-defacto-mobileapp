import { masters, name } from './data';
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
  type Api,
} from './support';

test.describe.configure({ mode: 'serial' });

const wbiOf = async (api: Api, driver: string) =>
  (await api.get<any[]>('/api/inward-weigh-bridge-entries')).find((entry) => entry.driver_name === driver);

const DRIVER = name('Ramu');

test('weigh in a truck with a photo and a note', async ({ page, api }) => {
  await masters(api);
  await signIn(page, '/operations/wbi-initial');
  await button(page, 'Weigh in').click();
  await button(page, 'Create entry').click();
  await toastText(page, /is required/);

  await choose(page, 'Source location', name('Unjha'));
  await choose(page, 'Weigh bridge', name('Main Kanta'));
  await field(page, 'Slip number').fill('S-1');
  await choose(page, 'Commodities', name('Zeera'));
  await button(page, 'Done').click();
  await field(page, 'Total bags').fill('100');
  await field(page, 'Loaded weight').fill('8000');
  await field(page, 'Vehicle no').fill('rj14ca1234');
  await field(page, 'Driver name').fill(DRIVER);
  await expect(field(page, 'Vehicle no')).toHaveValue('RJ-14-CA-1234');
  await expectAccessible(page);

  const add = page.getByRole('button', { name: /^Add memo for Whole truck/ });
  await add.click();
  await expectAccessible(page);
  await button(page, 'Write a note').click();
  await field(page, 'Note').fill('Tarpaulin torn');
  await button(page, 'Save note').click();
  await add.click();
  await button(page, 'Take photo').click();
  await button(page, 'Take photo').click();
  await expect(page.getByRole('dialog', { name: 'Save memo' })).toBeVisible();
  await expectAccessible(page);
  await field(page, 'Caption').fill('Rear of truck');
  await button(page, 'Save').click();
  await expect(page.getByRole('button', { name: 'Remove photo' })).toBeVisible();

  await button(page, 'Create entry').click();
  await toastText(page, /^WBI \d+ created$/);
  const entry = await wbiOf(api, DRIVER);
  expect(entry).toMatchObject({ vehicle_no: 'RJ-14-CA-1234', total_bags: 100, weight_fully_loaded: 8000 });

  // Both reach the server, and the card counts them.
  const count = page.getByRole('button', { name: `Memos of WBI ${entry.wbi_id}, 2` });
  await expect(count).toBeVisible();
  const { memos } = await api.get<{ memos: any[] }>(`/api/memos?scope_type=WBI&scope_id=${entry._id}`);
  expect(memos.map((memo) => [memo.kind, memo.text, memo.capture]).sort()).toEqual([
    ['NOTE', 'Tarpaulin torn', null],
    ['PHOTO', 'Rear of truck', 'LIVE'],
  ]);
  expect(memos.find((memo) => memo.kind === 'PHOTO').thumb_url).toBeTruthy();
});

test('look through memos, change a caption, record a voice note, delete one', async ({ page, api }) => {
  const entry = await wbiOf(api, DRIVER);
  await signIn(page, `/operations/wbi/${entry._id}`);
  await page.getByRole('button', { name: /^Open photo/ }).click();
  const viewer = page.getByRole('dialog', { name: /^(Photo|Note), Whole truck/ });
  await expect(page.getByText('Rear of truck')).toBeVisible();
  await expectAccessible(page);
  await viewer.getByRole('button', { name: 'Edit caption' }).click();
  await field(page, 'Caption').fill('Rear, seal broken');
  await button(page, 'Save').click();
  await toastText(page, 'Caption updated');
  await viewer.getByRole('button', { name: /^(Next|Previous)$/ }).click();
  await expect(viewer.getByText('Tarpaulin torn').last()).toBeInViewport();
  await viewer.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'Delete' }).click();
  await toastText(page, 'Note deleted');
  await expect(page.getByText('Photo 1 of 1')).toBeVisible();
  await button(page, 'Close').click();

  await button(page, `Add memo for Whole truck · WBI ${entry.wbi_id}`).click();
  await button(page, 'Record voice note').click();
  await button(page, 'Start recording').click();
  await expect(page.getByText('0:01')).toBeVisible();
  await button(page, 'Stop recording').click();
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  await expectAccessible(page);
  await button(page, 'Save').click();
  await expect(page.getByRole('button', { name: /^Open voice note/ })).toBeVisible();
  await page.getByRole('button', { name: /^Open voice note/ }).click();
  await button(page, 'Play').click();
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
});

test('a past vehicle fills in the driver', async ({ page }) => {
  await signIn(page, '/operations/wbi/form?mode=initial');
  await field(page, 'Vehicle no').pressSequentially('rj-14-ca');
  await page.getByRole('button', { name: new RegExp(`^Use RJ-14-CA-1234, Driver ${DRIVER}`) }).click();
  await expect(field(page, 'Driver name')).toHaveValue(DRIVER);
  await expect(field(page, 'Vehicle no')).toHaveValue('RJ-14-CA-1234');
  await expect(page.getByText(/\d PAST VEHICLE/)).toHaveCount(0);
});

test('a truck that was not weighed needs no weights or slip', async ({ page, api }) => {
  await signIn(page, '/operations/wbi/form?mode=initial');
  await page.getByRole('switch', { name: 'No weigh bridge' }).click();
  await expect(field(page, 'Slip number')).toHaveCount(0);
  await choose(page, 'Source location', name('Unjha'));
  if (!(await dropdown(page, 'Commodities').textContent())?.includes(name('Zeera'))) {
    await choose(page, 'Commodities', name('Zeera'));
    await button(page, 'Done').click();
  }
  await field(page, 'Total bags').fill('20');
  await field(page, 'Driver name').fill(name('Unweighed'));
  await button(page, 'Create entry').click();
  await toastText(page, /created$/);
  await expect(page.getByText('NO WEIGH BRIDGE').first()).toBeVisible();
  expect(await wbiOf(api, name('Unweighed'))).toMatchObject({ no_weighbridge: true, net_weight: 0 });
});

test('record the empty weight, and refuse one above the loaded weight', async ({ page, api }) => {
  const { wbi_id } = await wbiOf(api, DRIVER);
  await signIn(page, '/operations/wbi-final');
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await search(page, DRIVER);
  await button(page, `Record empty weight of WBI ${wbi_id}`).click();
  await field(page, 'Empty weight').fill('9000');
  await expect(page.getByText('Empty weight must be less than the loaded weight (8,000 kg)')).toBeVisible();
  await expect(button(page, 'Save weight')).toBeDisabled();
  await field(page, 'Empty weight').fill('3000.5');
  await expect(page.getByText('Net weight 4,999.5 kg')).toBeVisible();
  await button(page, 'Save weight').click();
  await toastText(page, 'Empty weight recorded');
  expect((await wbiOf(api, DRIVER)).net_weight).toBe(4999.5);
});

test('the date filter narrows the list and says so when nothing is left', async ({ page }) => {
  await signIn(page, '/operations/wbi-initial');
  await expect(page.getByText(new RegExp(DRIVER)).first()).toBeVisible();
  await page
    .getByRole('button', { name: /^Filter by date/ })
    .first()
    .click();
  await page.getByRole('radio', { name: /Yesterday/ }).click();
  await expect(page.getByText(/No weigh bridge entries in this date range/)).toBeVisible();
  await button(page, 'Show all dates').click();
  await expect(page.getByText(new RegExp(DRIVER)).first()).toBeVisible();
});

test('delete an entry nothing uses', async ({ page, api }) => {
  const { wbi_id } = await wbiOf(api, name('Unweighed'));
  await signIn(page, '/operations/wbi-initial');
  await search(page, name('Unweighed'));
  await page.getByRole('button', { name: `Actions for WBI ${wbi_id}` }).click();
  await button(page, 'Delete').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await toastText(page, `WBI ${wbi_id} deleted`);
  expect(await wbiOf(api, name('Unweighed'))).toBeUndefined();
});
