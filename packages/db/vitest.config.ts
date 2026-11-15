// Unit tests in Node: query building, the unit of work and the migration guard.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/*.test.{ts,js}"],
    coverage: {
      enabled: true,
      include: ["src/**"],
      thresholds: { lines: 80 },
    },
  },
});
