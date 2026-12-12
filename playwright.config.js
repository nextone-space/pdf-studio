import { defineConfig } from '@playwright/test';
import fs from 'fs';

const chromium = '/opt/pw-browsers/chromium';
export default defineConfig({
  testDir: './e2e',
  snapshotPathTemplate: '{testDir}/snapshots/{arg}{ext}',
  timeout: 60000,
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled' } },
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1440, height: 960 },
    acceptDownloads: true,
    trace: 'off',
    launchOptions: fs.existsSync(chromium) ? { executablePath: chromium } : {},
  },
  webServer: { command: 'npm run build && npx vite preview --port 4173', url: 'http://localhost:4173', reuseExistingServer: true, timeout: 120000 },
});
