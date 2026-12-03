import { defineConfig } from "@playwright/test";
const engine = process.env.EPISODE_BROWSER || "chromium";
const url = process.env.EPISODE_TEST_URL || "http://127.0.0.1:4286";
const channel = ["chrome", "msedge"].includes(engine) ? engine : undefined;
export default defineConfig({
  testDir: "./tests/browser",
  timeout: 45000,
  workers: 1,
  use: {
    baseURL: url,
    browserName: channel ? "chromium" : engine,
    channel,
    headless: true,
    acceptDownloads: true,
  },
  webServer: process.env.EPISODE_TEST_URL
    ? undefined
    : {
        command: "npm run preview -- --port 4286 --strictPort",
        url,
        reuseExistingServer: !process.env.CI,
        timeout: 30000,
      },
});
