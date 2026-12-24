import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  timeout: 60000,
  workers: 1,
  use: {
    baseURL: process.env.TEST_URL || "http://localhost:4173",
    channel: process.platform === "win32" ? "chrome" : undefined,
    viewport: { width: 1440, height: 900 },
  },
  expect: { timeout: 10000 },
});
