import { defineConfig, devices } from '@playwright/test';
import {
  resolveExtendedPlaywrightTarget, resolvePlaywrightCoverage, resolvePlaywrightTarget
} from './scripts/playwright-target.cjs';

const coverage = resolvePlaywrightCoverage(process.env);
const extendedSpecs = /(?:^|[\\/])(?:order-state-axes|pos-partial-cancel|reports-audit-browser|table-kitchen-live-sync|ui-layout-a|weekly-forecast)\.spec\.ts$/;
const { baseURL, storageState, webServer } = coverage === 'extended'
  ? resolveExtendedPlaywrightTarget(process.env) : resolvePlaywrightTarget(process.env);

export default defineConfig({
  testDir: './e2e',
  ...(coverage === 'extended' ? {
    testMatch: extendedSpecs,
    globalSetup: './scripts/playwright-extended-preflight.cjs'
  } : coverage === 'standard' ? { testIgnore: extendedSpecs } : {}),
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
