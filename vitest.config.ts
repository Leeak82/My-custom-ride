import { defineConfig } from "vitest/config"
import path from "path"

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false,
    globalSetup: "./tests/global-setup.ts",
    env: {
      DATABASE_URL: "file:/tmp/stillframe-test.db",
      DATA_DIR: "/tmp/stillframe-test-data",
      SESSION_SECRET: "test-secret",
      IMAGE_PROVIDER: "demo",
    },
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
})
