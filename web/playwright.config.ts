import { defineConfig, devices } from "@playwright/test";

// Two ways to run:
// - default: vite dev on :5173 with the api faked in the browser (e2e/fake-api.ts),
//   so the ui is tested without postgres;
// - E2E_BASE_URL=http://localhost:8081: against the real api serving the embedded
//   build (make build && ./bin/api), which also exercises the csp and the go fallback.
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
