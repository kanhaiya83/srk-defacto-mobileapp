import { defineConfig } from '@playwright/test';

// Set here rather than in a test file: a failed test restarts its worker, which
// would otherwise pick a new suffix and lose the records already made.
process.env.E2E_RUN ??= Date.now().toString(36).slice(-5).toUpperCase();

/**
 * End-to-end tests, run against the web build at phone size.
 *
 * They need the API and the app running — see "Testing" in the README. One
 * database is shared by every test, so they run one after another.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 45_000,
  expect: { timeout: 7_000 },
  workers: 1,
  fullyParallel: false,
  reporter: 'list',
  outputDir: 'e2e/.results',
  use: {
    baseURL: process.env.E2E_APP_URL ?? 'http://localhost:8081',
    viewport: { width: 390, height: 844 },
    timezoneId: 'Asia/Kolkata',
    // Entering animations otherwise leave elements "unstable" for every click.
    contextOptions: { reducedMotion: 'reduce' },
    actionTimeout: 7_000,
    // A made-up camera and microphone, so photos and voice notes can be tested.
    permissions: ['camera', 'microphone'],
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
