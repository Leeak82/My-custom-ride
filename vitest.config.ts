import { defineConfig } from "vitest/config"
import path from "path"

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    globalSetup: "./tests/global-setup.ts",
    env: {
      DATABASE_URL: process.env.DATABASE_URL || "",
      DIRECT_URL: process.env.DIRECT_URL || process.env.DATABASE_URL || "",
      DATA_DIR: "/tmp/car-modz-test-data",
      SESSION_SECRET: "test-secret",
      IMAGE_PROVIDER: "demo",
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
      "next/font/local": path.resolve(__dirname, "tests/stubs/next-font-local.ts"),
    },
  },
})
