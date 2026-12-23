import { defineConfig } from "@playwright/test";

// BASE_URL 由 run_verify.mjs 注入（被测工程起在哪个端口就指哪个）
export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 8_000 },
  reporter: [["json", { outputFile: process.env.PW_JSON ?? "/tmp/pw.json" }]],
  use: {
    baseURL: process.env.BASE_URL ?? "http://127.0.0.1:3100",
    headless: true,
    browserName: "chromium",
  },
});
