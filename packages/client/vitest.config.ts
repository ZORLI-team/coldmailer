import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.{ts,tsx}"],
    coverage: { include: ["src/**", "scripts/**"], exclude: ["src/generated/**"] },
  },
});
