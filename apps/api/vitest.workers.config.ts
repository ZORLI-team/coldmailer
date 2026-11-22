// Workers integration tests: run inside workerd with the bindings from wrangler.jsonc.
import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { TOPIC_QUEUES } from "./src/events/queues.ts";

/**
 * In tests every topic producer sends to a queue that has no consumer. With
 * wrangler.jsonc's consumers, events that a test's route or harness committed
 * on the real bindings were delivered in batches to the Worker's `queue()` in
 * the background, racing the test that sent them and at times still running
 * (importing modules, logging) when its file had finished, which vitest
 * reports as an EnvironmentTeardownError. Tests that check the consumer hand
 * it a batch themselves (`createMessageBatch`, `handleQueue`).
 */
const queueProducers = Object.fromEntries(
  Object.entries(TOPIC_QUEUES).map(([topic, binding]) => [
    binding,
    { queueName: `coldmailer-test-${topic}` },
  ]),
);

export default defineConfig({
  plugins: [
    cloudflareTest({ wrangler: { configPath: "./wrangler.jsonc" }, miniflare: { queueProducers } }),
  ],
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
  },
});
