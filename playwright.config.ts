import { defineConfig } from '@playwright/test';
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5173';
const previewUrl = new URL(baseURL);
if (previewUrl.hostname !== '127.0.0.1' || !previewUrl.port)
  throw new Error('Playwright targets must be an explicit local preview port');
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  use: { baseURL, trace: 'retain-on-failure' },
  webServer: {
    command: 'pnpm --filter @crm/web dev --port ' + previewUrl.port,
    url: baseURL + '/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
  projects: [
    { name: '1366', use: { viewport: { width: 1366, height: 768 } } },
    { name: '1440', use: { viewport: { width: 1440, height: 900 } } },
    { name: '1920', use: { viewport: { width: 1920, height: 1080 } } },
  ],
});
