// T-009: apps/api/wrangler.jsonc consumes every topic queue and the dead-letter
// queue, with retries matching RETRY_DELAYS_SECONDS, and runs the outbox sweep
// every OUTBOX_SWEEP_SECONDS, in every environment.
import { OUTBOX_SWEEP_SECONDS, RETRY_DELAYS_SECONDS } from "@ce/core/constants";
import { EVENT_TOPICS } from "@ce/core/events";
import { describe, expect, it } from "vitest";
import { CRON_JOBS, cronEvery } from "../cron/index.ts";
import { DEAD_LETTER_QUEUE_SUFFIX, TOPIC_QUEUES } from "./queues.ts";

const [text = ""] = Object.values(
  import.meta.glob<string>("../../wrangler.jsonc", {
    query: "?raw",
    import: "default",
    eager: true,
  }),
);

interface QueueConfig {
  producers: { binding: string; queue: string }[];
  consumers: { queue: string; max_retries?: number; dead_letter_queue?: string }[];
}
interface WorkerConfig {
  queues: QueueConfig;
  triggers: { crons: string[] };
}

/** wrangler.jsonc without its whole-line comments. */
const config = JSON.parse(
  text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n"),
) as WorkerConfig & { env: { dev: WorkerConfig; staging: WorkerConfig } };

describe.each([
  ["the top level", config, "coldmailer-staging"],
  // The deployed Worker: `staging` inherits the top level's crons.
  ["env.staging", { ...config, ...config.env.staging }, "coldmailer-staging"],
  ["env.dev", config.env.dev, "coldmailer-dev"],
] as const)("wrangler.jsonc, %s", (_label, worker, prefix) => {
  const deadLetterQueue = `${prefix}${DEAD_LETTER_QUEUE_SUFFIX}`;

  it("AC-F005-3 consumes every topic queue, retrying as often as RETRY_DELAYS_SECONDS allows, then dead-lettering", () => {
    const producers = new Map(worker.queues.producers.map((each) => [each.binding, each.queue]));
    for (const topic of EVENT_TOPICS) {
      const queue = producers.get(TOPIC_QUEUES[topic]);
      expect(queue).toBe(`${prefix}-${topic}`);
      expect(worker.queues.consumers).toContainEqual({
        queue,
        max_retries: RETRY_DELAYS_SECONDS.length,
        dead_letter_queue: deadLetterQueue,
      });
    }
  });

  it("AC-F005-4 consumes the dead-letter queue, which has no dead-letter queue of its own", () => {
    const consumer = worker.queues.consumers.find((each) => each.queue === deadLetterQueue);
    expect(consumer).toEqual({ queue: deadLetterQueue, max_retries: RETRY_DELAYS_SECONDS.length });
    expect(worker.queues.consumers).toHaveLength(EVENT_TOPICS.length + 1);
  });

  it("AC-F005-1 runs the outbox sweep every OUTBOX_SWEEP_SECONDS, and every schedule has jobs", () => {
    expect(worker.triggers.crons).toContain(cronEvery(OUTBOX_SWEEP_SECONDS));
    expect([...worker.triggers.crons].sort()).toEqual(Object.keys(CRON_JOBS).sort());
  });
});
