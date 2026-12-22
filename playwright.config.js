// @ts-check
const { defineConfig, devices } = require('@playwright/test');

// Optional: point at an already-installed Chromium instead of Playwright's download.
const chromiumLaunch = process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {};

module.exports = defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0, // regression tests should be deterministic; a flake is a bug
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node scripts/serve.js',
    url: 'http://127.0.0.1:4173/',
    reuseExistingServer: !process.env.CI,
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'], launchOptions: chromiumLaunch } },
    // Closest match to the real target: Safari on an iPad.
    { name: 'ipad-webkit', use: { ...devices['iPad Pro 11 landscape'] } },
  ],
});
