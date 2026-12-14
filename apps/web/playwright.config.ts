import { defineConfig } from "@playwright/test";
const baseURL = process.env.PLAYWRIGHT_URL || "http://127.0.0.1:3108";
export default defineConfig({
  testMatch: "**/tests/*.spec.ts",
  workers: 1,
  timeout: 45000,
  use: {
    baseURL,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    reducedMotion: "reduce",
  },
  webServer: process.env.PLAYWRIGHT_URL
    ? undefined
    : { command: "pnpm start -p 3108", url: baseURL, timeout: 120000 },
});
