import { defineConfig } from '@playwright/test';

const port = 5199;
export default defineConfig({
  testDir: 'e2e', workers: 1, timeout: 30_000, reporter: 'list',
  use: { baseURL: `http://localhost:${port}`, launchOptions: process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {} },
  webServer: { command: 'node scripts/start.ts', url: `http://localhost:${port}/api/shell`, timeout: 120_000, env: { ANTHROPIC_API_KEY: '', TALENT_DB: 'talent_e2e', TALENT_FRESH: '1', PORT: '3199', WEB_PORT: String(port) } },
});
