import { defineConfig, devices } from '@playwright/test';
import { resolvePlaywrightTarget } from './scripts/playwright-target.cjs';

const { baseURL, storageState, webServer } = resolvePlaywrightTarget(process.env);

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  expect: {
    timeout: 8000
  },
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    storageState,
    channel: process.env.PLAYWRIGHT_CHANNEL === 'chrome' ? 'chrome' : undefined,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure'
  },
  projects: [
    {
      name: 'Desktop Chrome',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 }
      }
    },
    {
      name: 'Mobile Layout',
      use: {
        viewport: { width: 393, height: 851 }
      }
    }
  ],
  webServer
});
