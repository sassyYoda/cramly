import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./tests/globalSetup.ts"],
    setupFiles: ["./tests/setup.ts"],
    fileParallelism: false,
    testTimeout: 20000,
    env: {
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://cramly:cramly@localhost:5432/cramly_test",
      JWT_SECRET: "test-secret-that-is-long-enough",
      CLIENT_URL: "http://localhost:5173",
    },
  },
});
