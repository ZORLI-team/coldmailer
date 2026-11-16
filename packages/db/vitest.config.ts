// Unit tests in Node: query building, the unit of work and the migration guard.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/*.test.{ts,js}"],
    // Linting with the real config and rendering in jsdom are slow under a full
    // parallel `pnpm verify`; a longer limit avoids timeouts, not failures.
    testTimeout: 30_000,
    coverage: {
      enabled: true,
      include: ["src/**"],
      thresholds: { lines: 80 },
    },
  },
});
