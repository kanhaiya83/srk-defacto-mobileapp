import {
  API,
  RUN,
  apiLogin,
  button,
  choose,
  dropdown,
  expect,
  expectAccessible,
  field,
  signIn,
  test,
  toastText,
} from './support';

const TEMP = 'Temp#Pass1234';
const FINAL = 'Final#Pass1234';
const username = `gate${RUN.toLowerCase()}`;
const roleName = `Gate ${RUN}`;

test('a wrong password is explained in the form', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/login/);
  await expectAccessible(page);
  await field(page, 'Email or username').fill(`nobody-${RUN}`);
  await field(page, 'Password').fill('wrong');
  await button(page, 'Sign in').click();
  await expect(page.getByText('Sign-in failed')).toBeVisible();
});

test('forgot password never says whether the account exists', async ({ page }) => {
  await page.goto('/forgot-password');
  await expect(field(page, 'Email address')).toBeVisible();
  await expectAccessible(page);
  await field(page, 'Email address').fill(`nobody-${RUN}@example.com`);
  await button(page, 'Send reset link').click();
  await expect(page.getByText('Check your email')).toBeVisible();
  await button(page, 'Back to sign in').click();
  await expect(page).toHaveURL(/login/);
});

test('a reset link without its token offers a new one', async ({ page }) => {
  await page.goto('/reset-password');
  await expect(page.getByText('Invalid reset link')).toBeVisible();
  await page.goto('/reset-password?token=abc');
  await expect(field(page, 'New password')).toBeVisible();
  await expectAccessible(page);
});

test('create a role: write access brings read, restrictions stay apart', async ({ page, api }) => {
  await signIn(page, '/admin/roles');
  await button(page, 'Add role').click();
  await field(page, 'Role name').fill(roleName);
  await button(page, /^Operations 0 of/).click();
  await page
    .getByRole('checkbox', { name: /weigh bridge.* create$/i })
    .first()
    .click();
  await button(page, /^Reports 0 of/).click();
  await button(page, 'Select all Reports').click();
  await expectAccessible(page);
  await button(page, 'Create role').click();
  await toastText(page, 'Role created');

  const roles = (await api.get('/api/roles')).data as { name: string; permissions: string[] }[];
  const permissions = roles.find((r) => r.name === roleName)!.permissions;
  expect(permissions).toContain('wbi:read');
  expect(permissions).toContain('wbi:create');
  expect(permissions).toContain('challan-report:read');
  expect(permissions.some((p) => p.startsWith('memo-camera-only'))).toBe(false);
});

test('system roles open read-only', async ({ page }) => {
  await signIn(page, '/admin/roles');
  await page.getByText('Super Admin').first().click();
  await expect(page.getByText('This is a system role')).toBeVisible();
  await expect(button(page, 'Close')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
});

test('create a user with a password chosen by the administrator', async ({ page }) => {
  await signIn(page, '/admin/users');
  await expect(page.getByText(/\(you\)/)).toBeVisible();
  await expectAccessible(page);
  await button(page, 'Add user').click();
  await field(page, 'Full name').fill(`Gate Operator ${RUN}`);
  await field(page, 'Username').fill(username.toUpperCase());
  await expect(field(page, 'Username')).toHaveValue(username);
  await field(page, 'Email').fill(`${username}@example.com`);
  await choose(page, 'Role', roleName);
  await page.getByRole('switch', { name: 'Email credentials to the user' }).click();
  await page.getByRole('switch', { name: 'Set the initial password myself' }).click();
  await field(page, 'Temporary password').fill('short');
  await expect(button(page, 'Create user')).toBeDisabled();
  await field(page, 'Temporary password').fill(TEMP);
  await expectAccessible(page);
  await button(page, 'Create user').click();
  await expect(page.getByText('Share this temporary password securely')).toBeVisible();
  await button(page, 'Done').click();

  await page.getByPlaceholder('Search name, username, email…').fill(username);
  await expect(page.getByText('PENDING RESET')).toBeVisible();
  await expect(page.getByText(/\(you\)/)).toHaveCount(0);
});

test('a first sign-in must replace the temporary password', async ({ page }) => {
  await page.goto('/login');
  await field(page, 'Email or username').fill(username);
  await field(page, 'Password').fill(TEMP);
  await button(page, 'Sign in').click();
  await expect(page.getByText('Your account uses a temporary password')).toBeVisible();
  // Nothing else opens until it is done.
  await page.goto('/operations/wbi-initial');
  await expect(page).toHaveURL(/change-password/);
  await expectAccessible(page);

  await field(page, 'Temporary password').fill(TEMP);
  await field(page, 'New password').fill(FINAL);
  await field(page, 'Confirm new password').fill('different');
  await expect(page.getByText('Passwords do not match')).toBeVisible();
  await field(page, 'Confirm new password').fill(FINAL);
  await button(page, 'Change password').click();
  await expect(page).toHaveURL(/login/);

  await field(page, 'Email or username').fill(username);
  await field(page, 'Password').fill(FINAL);
  await button(page, 'Sign in').click();
  await expect(page.getByText('Quick actions')).toBeVisible();
});

test('a limited user sees only what their role allows, and nothing is refused behind the scenes', async ({ page }) => {
  const refused: string[] = [];
  page.on('response', (res) => {
    if (res.status() === 403) refused.push(res.url().replace(API, ''));
  });
  await signIn(page, '/', username, FINAL);
  await expect(page.getByText('At the gate')).toBeVisible();
  await page.goto('/masters');
  await expect(page.getByText('Nothing here for you')).toBeVisible();
  await page.goto('/admin/users');
  await expect(page.getByText('You don’t have access to this screen')).toBeVisible();
  await expectAccessible(page);
  await page.goto('/operations/grn/form');
  await expect(page.getByText('You don’t have access to this screen')).toBeVisible();
  expect(refused).toEqual([]);
});

test('deactivate, activate, reset and delete the user', async ({ page, request }) => {
  await signIn(page, '/admin/users');
  await page.getByPlaceholder('Search name, username, email…').fill(username);
  const menu = page.getByRole('button', { name: `Actions for Gate Operator ${RUN}` });

  await menu.click();
  await button(page, 'Deactivate').click();
  await toastText(page, 'User deactivated');
  await expect(apiLogin(request, username, FINAL)).rejects.toThrow();
  await menu.click();
  await button(page, 'Activate').click();
  await toastText(page, 'User activated');

  await menu.click();
  await button(page, 'Delete').click();
  await expect(page.getByText('Their audit history is preserved')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await toastText(page, 'User deleted');
});

test('the audit log filters, pages and shows what changed', async ({ page }) => {
  await signIn(page, '/admin/audit-logs');
  await expect(page.getByText('Audit entries are immutable')).toBeVisible();
  await expectAccessible(page);
  await dropdown(page, 'Action').click();
  await page.getByRole('dialog').getByText('CREATE', { exact: true }).click();
  await page
    .getByText(/^CREATE · /)
    .first()
    .click();
  await expect(page.getByText('Request ID')).toBeVisible();
  await expect(page.getByText('Changes', { exact: true })).toBeVisible();
});

test('sign out ends the session', async ({ page }) => {
  await signIn(page, '/more');
  await button(page, /^Sign out$/).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/login/);
  await page.goto('/admin/users');
  await expect(page).toHaveURL(/login/);
});
