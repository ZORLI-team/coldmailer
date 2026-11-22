import { defineConfig } from "vitest/config";

/** Checks of the built site (dist/, built by `pnpm test` first) and its build code. */
export default defineConfig({
  test: { environment: "node", include: ["test/**/*.test.ts"] },
});
