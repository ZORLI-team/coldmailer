/**
 * Message batches for the consumer that record what it did with each message,
 * including the retry delay (the `cloudflare:test` batch does not keep it).
 */
import { newId } from "@ce/core/ids";
import { consumeBatch } from "../consumer.ts";
import type { EventRuntime } from "../runtime.ts";

export const TOPIC_QUEUE = "coldmailer-staging-mail";
export const DEAD_LETTER_QUEUE = "coldmailer-staging-dead-letters";

export interface Delivered {
  acked: boolean;
  retried: boolean;
  delaySeconds: number | undefined;
}

/** Delivers one message (on its `attempts`-th try) and answers whether it was acked or retried. */
export async function deliver(
  runtime: EventRuntime,
  body: unknown,
  options: { attempts?: number; queue?: string } = {},
): Promise<Delivered> {
  const result: Delivered = { acked: false, retried: false, delaySeconds: undefined };
  const message: Message = {
    id: newId("evt"),
    timestamp: new Date(runtime.now()),
    attempts: options.attempts ?? 1,
    body,
    ack: () => {
      result.acked = true;
    },
    retry: (retryOptions) => {
      result.retried = true;
      result.delaySeconds = retryOptions?.delaySeconds;
    },
  };
  const batch: MessageBatch = {
    queue: options.queue ?? TOPIC_QUEUE,
    messages: [message],
    metadata: {
      metrics: { backlogCount: 0, backlogBytes: 0, oldestMessageTimestamp: new Date(0) },
    },
    ackAll: () => {
      message.ack();
    },
    retryAll: (retryOptions) => {
      message.retry(retryOptions);
    },
  };
  await consumeBatch(runtime, batch);
  return result;
}
