import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.FRUTIGER_TEST_URL ?? 'http://127.0.0.1:5178';
const requestedBrowser = process.env.FRUTIGER_BROWSER;
const channel = requestedBrowser === 'chrome' || (requestedBrowser !== 'chromium' && process.platform === 'darwin')
  ? 'chrome' : undefined;

export default defineConfig({
  testDir: './tests',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: 'list',
  outputDir: './test-results',
  snapshotPathTemplate: '{testDir}/{testFileDir}/__screenshots__/{arg}{ext}',
  use: {
    baseURL,
    headless: process.env.FRUTIGER_HEADED !== '1',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: process.env.FRUTIGER_TEST_URL ? undefined : {
    command: 'npm run dev',
    url: baseURL,
    reuseExistingServer: true,
    timeout: 30_000,
  },
  projects: [
    {
      name: 'e2e',
      testMatch: '**/e2e/*.spec.ts',
      use: { ...devices['Desktop Chrome'], channel, viewport: { width: 1440, height: 900 } },
    },
    {
      name: 'visual',
      testMatch: '**/visual/*.spec.ts',
      use: {
        ...devices['Desktop Chrome'],
        channel,
        headless: process.env.FRUTIGER_HEADED === '0',
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
      },
    },
  ],
});
