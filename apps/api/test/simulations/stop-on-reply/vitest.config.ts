// The full stop-on-reply simulation for the G1 gate (T-041, AC-F032-5): 500
// enrolments by default, run with `pnpm --filter @ce/api test:simulation`.
// SIMULATION_ENROLLMENTS and SIMULATION_SEED in the shell change the size
// and the seed (to repeat a failing run). Test bindings only; no Worker
// configuration (D-024).
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const FULL_RUN = "500";
const seed = process.env.SIMULATION_SEED;

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        bindings: {
          SIMULATION_ENROLLMENTS: process.env.SIMULATION_ENROLLMENTS ?? FULL_RUN,
          ...(seed === undefined ? {} : { SIMULATION_SEED: seed }),
        },
      },
    }),
  ],
  test: {
    include: ["test/simulations/stop-on-reply/stop-on-reply.test.ts"],
    // The run logs its counts (seed, sends, replies, out-of-office, violations) for the gate's
    // evidence; the verbose reporter prints a passing test's logs, which an agent's would hide.
    reporters: ["verbose"],
  },
});
