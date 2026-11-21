import { defineConfig } from "vitest/config";

/** Browser checks of the built site in Chromium: `pnpm --filter @ce/site test:browser`. */
export default defineConfig({
  test: {
    environment: "node",
    include: ["e2e/**/*.e2e.ts"],
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
