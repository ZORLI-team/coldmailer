import { defineConfig } from "vitest/config";

/** Browser checks of the UI gallery in Chromium: `pnpm --filter @ce/ui test:e2e`. */
export default defineConfig({
  test: {
    environment: "node",
    include: ["e2e/**/*.e2e.ts"],
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
