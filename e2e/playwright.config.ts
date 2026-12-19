import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 120000,
  use: {
    baseURL: process.env.FRONTEND_URL || "http://localhost:3000",
    headless: true,
  },
});
