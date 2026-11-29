import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  use: { baseURL: 'http://127.0.0.1:5173', trace: 'retain-on-failure' },
  webServer: {
    command: 'pnpm dev',
    url: 'http://127.0.0.1:5173/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
  projects: [
    { name: '1366', use: { viewport: { width: 1366, height: 768 } } },
    { name: '1440', use: { viewport: { width: 1440, height: 900 } } },
    { name: '1920', use: { viewport: { width: 1920, height: 1080 } } },
  ],
});
