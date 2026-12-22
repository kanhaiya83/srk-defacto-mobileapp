import type { Page } from '@playwright/test';

import { NAV_SECTIONS } from '../src/config/navigation';
import { API, expect, expectAccessible, expectNoSidewaysScroll, RUN, signIn, test, type Api } from './support';

/**
 * Checks that hold for every screen, over whatever the other tests left behind:
 * each opens, reads well in the dark on the narrowest phones, and asks for
 * nothing a role that may only open that one screen would be refused.
 */

const PASSWORD = 'Every-Screen#2026';

/** Screens of one record, and where to find a record for them. */
const RECORDS = [
  ['/operations/wbi/', '/api/inward-weigh-bridge-entries', 'wbi'],
  ['/operations/grn/', '/api/generate-grn-entries', 'grn'],
  ['/operations/inward-entry/billing/', '/api/generate-grn-entries', 'billing'],
  ['/operations/challan-report/', '/api/inward-entries', 'challan-report'],
  ['/operations/prelot/', '/api/pre-lots', 'prelot'],
  ['/operations/lot/form?id=', '/api/lots', 'lot'],
  ['/operations/lot-output/', '/api/lots', 'lot'],
  ['/operations/transfer-challan-report/', '/api/transfer-challans', 'transfer-challan-report'],
  ['/operations/initial-stock/', '/api/initial-stocks', 'initial-stock'],
  ['/operations/saleorder/', '/api/sale-orders', 'saleorder'],
  ['/operations/preoutward/', '/api/pre-outwards', 'preoutward'],
  ['/operations/wbo/', '/api/outward-weigh-bridge-entries', 'wbo'],
  ['/operations/outward/', '/api/outwards', 'outward'],
  ['/operations/outward-challan-report/', '/api/outwards', 'outward-challan-report'],
] as const;

const FORMS = [
  ['/operations/wbi/form?mode=initial', 'wbi'],
  ['/operations/grn/form', 'grn'],
  ['/operations/prelot/form', 'prelot'],
  ['/operations/lot/form', 'lot'],
  ['/operations/stock-transfer/form', 'stock-transfer'],
  ['/operations/initial-stock/form', 'initial-stock'],
  ['/operations/saleorder/form', 'saleorder'],
  ['/operations/preoutward/form', 'preoutward'],
  ['/operations/wbo/form', 'wbo'],
  ['/operations/outward/form', 'outward'],
] as const;

/**
 * Screens about another module's records, which the server refuses without
 * that module too, here as in the web client.
 */
const ALSO_NEEDS: Record<string, string> = {
  'item-rates': 'grade:read',
  billing: 'grn:read',
  'challan-report': 'inward-entry:read',
  'outward-challan-report': 'outward:read',
};

const MENU = NAV_SECTIONS.flatMap((section) => section.items);

async function recordScreens(api: Api) {
  const screens: { path: string; module: string }[] = [];
  for (const [path, from, module] of RECORDS) {
    const [record] = await api.get<{ _id: string }[]>(from);
    if (record) screens.push({ path: path + record._id, module });
  }
  return screens;
}

const settled = async (page: Page) => {
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/^Loading.*…$/)).toHaveCount(0);
};

test.describe('in the dark, on a 320 pixel phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, colorScheme: 'dark' });
  test.setTimeout(90_000);

  const check = async (page: Page, paths: string[]) => {
    await signIn(page, '/');
    for (const path of paths) {
      await test.step(path, async () => {
        await page.goto(path);
        await settled(page);
        await expectAccessible(page);
        await expectNoSidewaysScroll(page);
      });
    }
  };

  // A few at a time, so that no one test is slow and they can be run side by side.
  const EACH = 8;
  const paths = MENU.map((item) => item.path);
  for (let from = 0; from < paths.length; from += EACH) {
    const some = paths.slice(from, from + EACH);
    test(`lists from ${some[0]}`, ({ page }) => check(page, some));
  }
  for (const part of [0, 1]) {
    test(`records, part ${part + 1}`, async ({ page, api }) =>
      check(
        page,
        (await recordScreens(api)).map((screen) => screen.path).filter((_, index) => index % 2 === part)
      ));
  }
  test('forms', ({ page }) =>
    check(
      page,
      FORMS.map(([path]) => path)
    ));
});

test.describe('with one permission only', () => {
  test.setTimeout(90_000);

  /** A user whose role is changed before each screen. */
  async function visitor(api: Api, page: Page, tag: string) {
    const name = `Only ${tag} ${RUN}`;
    const username = `only.${tag}.${RUN}`.toLowerCase();
    const role = (await api.post('/api/roles', { name, permissions: ['wbi:read'], isActive: true })).data;
    await api.post('/api/users', {
      name,
      username,
      email: `${username}@example.com`,
      password: `Temp-${PASSWORD}`,
      role: role._id,
      isActive: true,
      sendWelcomeEmail: false,
    });
    const login = async (password: string) => {
      const res = await page.request.post(`${API}/api/auth/login`, { data: { identifier: username, password } });
      expect(res.ok()).toBe(true);
      return (await res.json()).data.accessToken as string;
    };
    const token = await login(`Temp-${PASSWORD}`);
    await page.request.post(`${API}/api/auth/change-password`, {
      headers: { authorization: `Bearer ${token}` },
      data: { currentPassword: `Temp-${PASSWORD}`, newPassword: PASSWORD, confirmPassword: PASSWORD },
    });

    const refused = new Set<string>();
    page.on('response', (res) => {
      if (res.status() === 403) refused.add(new URL(res.url()).pathname);
    });
    const become = async (permissions: string[]) => {
      await api.put(`/api/roles/${role._id}`, { permissions });
      // Changing a role signs its users out.
      await login(PASSWORD);
    };
    const visit = async (path: string, module: string, also: string[] = []) => {
      const permissions = [`${module}:read`, ...also, ...(ALSO_NEEDS[module] ? [ALSO_NEEDS[module]] : [])];
      await become(permissions);
      refused.clear();
      await page.goto(path);
      await settled(page);
      // On the screen itself, not sent to the sign-in page.
      expect(new URL(page.url()).pathname).toBe(path.split('?')[0]);
      await expect(page.getByText('You don’t have access to this screen'), path).toHaveCount(0);
      return [...refused].map((url) => `${path} asked for ${url}`);
    };
    return { visit, become };
  }

  for (const part of [0, 1, 2]) {
    test(`lists, part ${part + 1}`, async ({ page, api }) => {
      const { visit } = await visitor(api, page, `lists${part}`);
      const refused: string[] = [];
      for (const item of MENU.filter((_, index) => index % 3 === part)) {
        refused.push(...(await visit(item.path, item.module)));
      }
      expect(refused).toEqual([]);
    });
  }

  test('its records', async ({ page, api }) => {
    const { visit } = await visitor(api, page, 'records');
    const refused: string[] = [];
    for (const { path, module } of await recordScreens(api)) refused.push(...(await visit(path, module)));
    expect(refused).toEqual([]);
  });

  test('new records', async ({ page, api }) => {
    const { visit } = await visitor(api, page, 'forms');
    const refused: string[] = [];
    for (const [path, module] of FORMS)
      refused.push(...(await visit(path, module, [`${module}:create`, ...(module === 'grn' ? ['wbi:read'] : [])])));
    expect(refused).toEqual([]);
  });

  test('says which access a screen is missing', async ({ page, api }) => {
    const { become } = await visitor(api, page, 'missing');
    await become(['challan-report:read']);
    await page.goto('/operations/challan-report');
    await expect(page.getByText(/^Your role also needs access to Inward Entry \(view\)/).first()).toBeVisible();
    await become(['lot:read', 'lot:create']);
    await page.goto('/operations/lot/form');
    await expect(page.getByText(/^Your role also needs access to Pre-Lot \(view\)/)).toBeVisible();
    await expectAccessible(page);
  });
});
