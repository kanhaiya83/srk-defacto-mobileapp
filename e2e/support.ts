import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test';

export const API = process.env.E2E_API_URL ?? 'http://localhost:5000';
const USER = process.env.E2E_USER ?? 'superadmin';
const PASSWORD = process.env.E2E_PASSWORD ?? '';

/** Different on every run, so the tests can run more than once on one database. */
export const RUN = process.env.E2E_RUN!;

/** The API as the signed-in user, for setting up and checking what a test does not itself cover. */
export class Api {
  constructor(
    private readonly request: APIRequestContext,
    private readonly token: string
  ) {}

  private async send<T>(method: 'get' | 'post' | 'put' | 'patch' | 'delete', path: string, data?: unknown): Promise<T> {
    const res = await this.request[method](`${API}${path}`, {
      data,
      headers: { authorization: `Bearer ${this.token}` },
    });
    if (!res.ok()) throw new Error(`${method.toUpperCase()} ${path} → ${res.status()}: ${await res.text()}`);
    return (await res.json()) as T;
  }

  get = <T = any>(path: string) => this.send<T>('get', path);
  post = <T = any>(path: string, data: unknown) => this.send<T>('post', path, data);
  put = <T = any>(path: string, data: unknown) => this.send<T>('put', path, data);
  patch = <T = any>(path: string, data: unknown) => this.send<T>('patch', path, data);
  delete = <T = any>(path: string) => this.send<T>('delete', path);
}

export async function apiLogin(request: APIRequestContext, identifier = USER, password = PASSWORD) {
  const res = await request.post(`${API}/api/auth/login`, { data: { identifier, password } });
  if (!res.ok()) throw new Error(`Sign-in as ${identifier} failed: ${res.status()} ${await res.text()}`);
  return (await res.json()).data.accessToken as string;
}

/** Signs the page in through the refresh cookie, then opens `path`. */
export async function signIn(page: Page, path = '/', identifier?: string, password?: string) {
  await apiLogin(page.request, identifier, password);
  await page.goto(path);
}

export const test = base.extend<{ api: Api; errors: string[] }>({
  api: async ({ playwright }, provide) => {
    const request = await playwright.request.newContext();
    await provide(new Api(request, await apiLogin(request)));
    await request.dispose();
  },
  /** Fails a test whose page threw or logged an error, even when it looked right. */
  errors: [
    async ({ page }, provide) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text());
      });
      await provide(errors);
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** A form control by its label, whether it is required or not. */
export const field = (page: Page, label: string) =>
  page
    .locator(
      `input[aria-label="${label}"]:visible, input[aria-label="${label}, required"]:visible, textarea[aria-label="${label}"]:visible, textarea[aria-label="${label}, required"]:visible`
    )
    .last();

export const button = (page: Page, name: string | RegExp) =>
  page
    .getByRole('button', { name, exact: typeof name === 'string' })
    .locator('visible=true')
    .last();

/** The trigger of a dropdown, whose name reads "Label. Chosen value". */
export const dropdown = (page: Page, label: string) =>
  page
    .getByRole('button', { name: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(, required)?\\. `) })
    .locator('visible=true')
    .last();

/** Picks an option from a dropdown by its visible text. */
export async function choose(page: Page, label: string, option: string | RegExp) {
  // The corner, because the middle can hold the remove button of something already chosen.
  await dropdown(page, label).click({ position: { x: 4, y: 4 } });
  const sheet = page.getByRole('dialog').last();
  const search = sheet.getByLabel('Search options');
  // Long lists only draw the options in view, so what is wanted is searched for first.
  const text = typeof option === 'string' ? option : option.source.includes(RUN) ? RUN : '';
  if (text && (await search.count())) await search.fill(text);
  await sheet
    .getByText(option, { exact: typeof option === 'string' })
    .first()
    .click();
}

export const toastText = (page: Page, text: string | RegExp) =>
  expect(page.getByRole('alert').getByText(text).first()).toBeVisible();

/** WCAG A and AA problems on the page as it stands. */
export async function expectAccessible(page: Page) {
  // A sheet only counts as a dialog once it has finished opening.
  await page.waitForTimeout(350);
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    // Experimental, and wrong here: it joins the text of neighbouring elements
    // without a space, so "Reports" beside "3 of 3" never matches its own label.
    .disableRules(['label-content-name-mismatch'])
    .analyze();
  expect(
    violations.map(
      (v) =>
        `${v.id}: ${v.nodes.map((n) => `${n.target.join(' ')} — ${n.failureSummary?.split('\n')[1]?.trim()}`).join(' | ')}`
    )
  ).toEqual([]);
}

export async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** Narrows a list to the rows matching `text`. */
export const search = (page: Page, text: string) =>
  page
    .getByRole('textbox', { name: /^Search/ })
    .locator('visible=true')
    .last()
    .fill(text);
