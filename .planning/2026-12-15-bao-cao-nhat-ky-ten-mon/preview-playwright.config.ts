import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '../../e2e', workers: 1, retries: 0, timeout: 120000,
  expect: { timeout: 8000 }, reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4015', channel: 'chrome', trace: 'retain-on-failure' },
  projects: [
    { name: 'Desktop Chrome', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'Mobile Layout', use: { viewport: { width: 393, height: 851 } } },
  ],
});