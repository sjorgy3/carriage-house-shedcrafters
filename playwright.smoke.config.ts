import { defineConfig, devices } from "@playwright/test";

// Checks the live site right after a deploy (npm run test:smoke). Read-only: it never sends a
// quote request, an email, or tracking data. SMOKE_URL picks another address (e.g. a test stage).
export default defineConfig({
  testDir: "tests/smoke",
  fullyParallel: true,
  retries: 2, // CloudFront can take a moment after a deploy
  timeout: 30_000,
  reporter: [["list"]],
  use: { baseURL: process.env.SMOKE_URL || "https://www.carriagehousesheds.com", ...devices["Desktop Chrome"], channel: process.env.CI ? undefined : "chrome" },
});
