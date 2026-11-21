/**
 * The topic queues (docs/ARCHITECTURE.md, Queues registry): each event topic
 * of F-005 is sent to one producer binding of apps/api/wrangler.jsonc.
 */
import { EVENT_TOPICS, type EventTopic } from "@ce/core/events";
import type { WorkerBindings } from "../config/env.ts";

export const TOPIC_QUEUES = Object.freeze({
  mail: "QUEUE_MAIL",
  ai: "QUEUE_AI",
  send: "QUEUE_SEND",
  research: "QUEUE_RESEARCH",
  tracking: "QUEUE_TRACKING",
  delivery: "QUEUE_DELIVERY",
  system: "QUEUE_SYSTEM",
} as const satisfies Record<EventTopic, keyof WorkerBindings>);

/** The queue every Cloudflare consumer moves a message to after its last retry. */
export const DEAD_LETTER_QUEUE_SUFFIX = "-dead-letters";

/**
 * Cloudflare Queues accepts at most this many messages in one `sendBatch`
 * (a platform limit of Queues, not a product policy).
 */
export const QUEUE_SEND_BATCH_MESSAGES = 100;

/** What the dispatcher needs of a producer binding. */
export type QueueProducer = Pick<Queue, "sendBatch">;
export type TopicProducers = Readonly<Record<EventTopic, QueueProducer>>;

/** The producer binding of every topic, from the Worker's env. */
export function topicProducers(
  env: Pick<WorkerBindings, (typeof TOPIC_QUEUES)[EventTopic]>,
): TopicProducers {
  const producers: Partial<Record<EventTopic, QueueProducer>> = {};
  for (const topic of EVENT_TOPICS) producers[topic] = env[TOPIC_QUEUES[topic]];
  return Object.freeze(producers as Record<EventTopic, QueueProducer>);
}

/** True for a batch that came from the dead-letter queue rather than a topic queue. */
export function isDeadLetterQueue(queueName: string): boolean {
  return queueName.endsWith(DEAD_LETTER_QUEUE_SUFFIX);
}
