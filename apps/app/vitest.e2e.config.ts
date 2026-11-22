import { defineConfig } from "vitest/config";

/** Browser checks of the app against the API and fakes: `pnpm --filter @ce/app test:e2e`. */
export default defineConfig({
  test: {
    environment: "node",
    include: ["e2e/**/*.e2e.ts"],
    testTimeout: 120_000,
    hookTimeout: 240_000,
    fileParallelism: false,
  },
});
