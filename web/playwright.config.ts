import { defineConfig, devices } from "@playwright/test";

const real = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: !real,
  workers: real ? 1 : undefined,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: real ?? "http://localhost:5173",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: real
    ? undefined
    : { command: "npm run dev -- --port 5173 --strictPort", url: "http://localhost:5173", reuseExistingServer: !process.env.CI },
});
