import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 32000,
  use: {
    baseURL: "http://interview.localhost:4399",
    viewport: { width: 1280, height: 800 },
    browserName: "chromium",
    trace: "off",
    launchOptions: {
      args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--mute-audio"],
    },
  },
  webServer: {
    command: "node scripts/test-server.mjs",
    url: "http://127.0.0.1:4399",
    reuseExistingServer: false,
    gracefulShutdown: { signal: "SIGTERM", timeout: 4000 },
    timeout: 30000,
  },
})
