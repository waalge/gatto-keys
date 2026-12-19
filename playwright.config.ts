import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4173/gatto/';
export default defineConfig({
  testDir: './e2e',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --base /gatto/',
    url: baseURL,
    reuseExistingServer: false,
  },
});
