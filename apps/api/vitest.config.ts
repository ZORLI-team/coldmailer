// Checks of what the API serves to run in a browser (the agent cards, CR-159), in jsdom.
// Everything else runs inside workerd: vitest.workers.config.ts.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { environment: "node", include: ["test-dom/**/*.test.js"] },
});
