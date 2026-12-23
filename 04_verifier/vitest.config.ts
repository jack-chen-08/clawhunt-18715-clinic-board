import { defineConfig } from "vitest/config";
import path from "node:path";

// 被测工程目录：默认 ../03_reference，可用 VERIFY_TARGET 指向 ../02_starter
const target = path.resolve(__dirname, process.env.VERIFY_TARGET ?? "../03_reference");

export default defineConfig({
  resolve: {
    alias: { "@app": path.join(target, "src") },
  },
  test: {
    root: __dirname,
    include: ["tests/unit/**/*.test.ts"],
    reporters: ["default"],
  },
});
