import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';

const baseURL = 'http://127.0.0.1:4019';
export default defineConfig({
  testDir: '../e2e', fullyParallel: false, workers: 1, retries: 0,
  timeout: 45_000, expect: { timeout: 8_000 }, reporter: 'list',
  use: { baseURL, channel: 'chrome', trace: 'retain-on-failure' },
  projects: [
    { name: 'Desktop Chrome', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'Mobile Layout', use: { viewport: { width: 393, height: 851 } } }
  ],
  webServer: {
    command: 'node design-plans/start-ui-sync-preview.cjs',
    cwd: path.resolve(__dirname, '..'),
    url: baseURL + '/health',
    reuseExistingServer: false, timeout: 25_000
  },
});