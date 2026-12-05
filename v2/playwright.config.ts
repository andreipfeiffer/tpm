import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

// Browser tests run against a server on the test database, seeded by e2e/global-setup.ts.
// Resolved from this file, not the current folder: editors load the config from the repo root.
process.loadEnvFile(fileURLToPath(new URL(".env.test", import.meta.url)));
const PORT = 3013;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  globalSetup: "./e2e/global-setup.ts",
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "node --env-file=.env.test src/server.ts",
    env: { PORT: String(PORT) },
    url: `http://localhost:${PORT}/health`,
    reuseExistingServer: false,
  },
});
