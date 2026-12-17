import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: "e2e",
  // One API and one database for the whole run: keep writes in a predictable order.
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    // The API serves the built UI, as in the Docker image (see the e2e job in ci.yml).
    baseURL: process.env.BLOOM_E2E_URL ?? "http://localhost:8000",
    trace: "on-first-retry",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
    // Chromium with the iPhone 14 viewport and touch; WebKit is not installed.
    { name: "phone", use: { ...devices["iPhone 14"], browserName: "chromium" } },
  ],
})
