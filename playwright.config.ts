import { defineConfig, devices } from "@playwright/test";

// Run with `npm test` (scripts/test.mjs), which starts a throwaway database and builds the app first.
const baseURL = process.env.TEST_BASE_URL || "http://localhost:3210";
// Use the Chrome already on the Mac; CI installs Playwright's Chromium instead.
const channel = process.env.CI ? undefined : "chrome";

export default defineConfig({
  testDir: "tests",
  testIgnore: ["smoke/**"],
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  timeout: 30_000,
  expect: { timeout: 8_000 },
  use: { baseURL, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "unit", testDir: "tests/unit" },
    { name: "api", testDir: "tests/api" },
    { name: "e2e", testDir: "tests/e2e", use: { ...devices["Desktop Chrome"], channel } },
    // The team uses iPhones: run the browser tests again at iPhone size
    { name: "mobile", testDir: "tests/e2e", use: { ...devices["Desktop Chrome"], channel, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: devices["iPhone 15"].userAgent } },
  ],
  webServer: process.env.SKIP_WEBSERVER ? undefined : {
    command: `npx next start -p ${process.env.TEST_PORT || 3210}`,
    url: `${baseURL}/admin/login`,
    reuseExistingServer: false,
    timeout: 60_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
