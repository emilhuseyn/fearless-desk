import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  use: { baseURL: "http://localhost:5193", viewport: { width: 1600, height: 1000 } },
  webServer: { command: "npx vite --port 5193 --strictPort", url: "http://localhost:5193", reuseExistingServer: false },
});
