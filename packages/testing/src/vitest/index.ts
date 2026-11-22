import { cloudflareTest } from "@cloudflare/vitest-plugin";
import type { ViteUserConfig } from "vitest/config";

export interface WorkersTestOptions {
  /** The Worker's Wrangler config, relative to the package that runs the tests. */
  wranglerConfigPath?: string;
  include?: string[];
}

/**
 * The shared Workers integration test config: tests run inside workerd with
 * the bindings from wrangler.jsonc (local D1, R2, KV and Queues). A Worker's
 * `vitest.workers.config.ts` is `export default workersTestConfig()`.
 */
export function workersTestConfig(options: WorkersTestOptions = {}): ViteUserConfig {
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: options.wranglerConfigPath ?? "./wrangler.jsonc" },
      }),
    ],
    test: {
      include: options.include ?? ["src/**/*.test.ts", "test/**/*.test.ts"],
    },
  };
}
