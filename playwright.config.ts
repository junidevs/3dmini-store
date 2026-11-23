import { defineConfig, devices } from '@playwright/test';

/**
 * Browser E2E + accessibility (MASTER_PROMPT <testing_and_quality>) against the running Docker
 * stack (`docker compose up --build`). WebKit covers functionality only, not 3D performance.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: process.env.WEB ?? 'http://localhost:3000',
    trace: 'retain-on-failure',
    locale: 'pl-PL',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 13'] }, grep: /@mobile/ },
  ],
});
