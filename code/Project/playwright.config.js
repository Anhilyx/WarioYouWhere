import { defineConfig } from '@playwright/test';
const windows = process.platform === 'win32';
export default defineConfig({
  testDir: './e2e', outputDir: '.cache/testing/results', timeout: 60000, expect: { timeout: 10000 }, workers: 1, fullyParallel: false,
  reporter: 'list', use: { baseURL: 'http://localhost:8180', browserName: 'chromium', channel: process.env.PLAYWRIGHT_CHANNEL || (windows ? 'msedge' : undefined), viewport: { width: 1440, height: 1000 }, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: { command: windows ? 'npm.cmd run dev' : 'npm run dev', url: 'http://localhost:8180', reuseExistingServer: false, timeout: 60000, env: { FRONTEND_PORT: '8180', BACKEND_PORT: '3100', FRONTEND_ORIGIN: 'http://localhost:8180', SQLITE_FILENAME: process.env.E2E_DATABASE || '../.cache/testing/db/e2e.sqlite', DB_CLIENT: 'better-sqlite3', ROUTING_PROVIDER: 'local', SEED_DEMO: 'true', AUTO_MIGRATE: 'true' } },
});
