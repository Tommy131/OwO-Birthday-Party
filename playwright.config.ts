import { defineConfig, devices } from "@playwright/test";

const defaultBaseUrl = "http://127.0.0.1:5175";
const baseURL = process.env.APP_BASE_URL ?? defaultBaseUrl;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  ...(process.env.APP_BASE_URL
    ? {}
    : {
        webServer: {
          command: "npx vite --host 127.0.0.1 --port 5175 --strictPort",
          url: `${defaultBaseUrl}/?demo=1`,
          reuseExistingServer: !process.env.CI,
          timeout: 60_000,
        },
      }),
  projects: [
    {
      name: "desktop-chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
    {
      name: "mobile-chromium",
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } },
    },
  ],
});
