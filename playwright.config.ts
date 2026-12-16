import { defineConfig, devices } from "@playwright/test";

// End-to-end tests against the local stack: the app on :3000, the fake
// clubs on :4101/:4102 and Supabase from `npm run db:start`. Never the
// real clubs or the hosted project.
//
// Port 3000 is fixed: the local Supabase send_sms hook calls
// http://host.docker.internal:3000 (supabase/config.jsonc).
const PORT = 3000;
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  // At most two browsers at once (the user's limit, 2026-12-16).
  workers: isCI ? 1 : 2,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    // Most people book from a phone. Pixel uses Chromium: one browser to install.
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: "npm run fake-clubs",
      // Both fakes start together; an open port means they're listening.
      port: 4101,
      reuseExistingServer: !isCI,
      stdout: "ignore",
    },
    {
      // CI tests the production build; locally, reuse a running `npm run dev`.
      command: isCI ? "npm run build && npm run start" : "npm run dev",
      url: `http://localhost:${PORT}`,
      reuseExistingServer: !isCI,
      timeout: 180_000,
    },
  ],
});
