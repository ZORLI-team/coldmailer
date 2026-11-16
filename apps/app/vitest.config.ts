import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/** Unit and component tests in jsdom; the browser checks are in vitest.e2e.config.ts. */
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    // Linting with the real config and rendering in jsdom are slow under a full
    // parallel `pnpm verify`; a longer limit avoids timeouts, not failures.
    testTimeout: 30_000,
    include: ["test/**/*.test.{ts,tsx}"],
    setupFiles: ["test/setup.ts"],
    coverage: {
      include: ["src/**", "worker/**"],
      exclude: ["src/route-tree.gen.ts", "src/main.tsx", "src/routes/dev/**"],
    },
  },
});
