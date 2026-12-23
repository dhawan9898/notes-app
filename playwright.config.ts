import { defineConfig, devices } from '@playwright/test';

// End-to-end tests of the built site in a real browser. Run `npm run build` first, then `npm run test:e2e`.
// BASE must match the one the site was built with (the Pages build uses /notes-app).
const base = `${process.env.BASE ?? ''}`.replace(/\/*$/, '/').replace(/^\/*/, '/');
const url = `http://localhost:4321${base}`;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: url, serviceWorkers: 'block', trace: 'off' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: { command: 'npx astro preview --port 4321', url, reuseExistingServer: !process.env.CI },
});
