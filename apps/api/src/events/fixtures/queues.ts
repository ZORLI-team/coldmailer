/** Topic producers that record what they were sent, and can be told to refuse. */
import { EVENT_TOPICS, type EventTopic } from "@ce/core/events";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { QueuedEvent } from "../dispatcher.ts";
import type { QueueProducer, TopicProducers } from "../queues.ts";

export interface RecordingQueues {
  producers: TopicProducers;
  /** Every event sent, by topic, in order. */
  sent: Record<EventTopic, QueuedEvent[]>;
  all(): QueuedEvent[];
  /** While true, every send throws `dependency.unavailable`. */
  failing: boolean;
}

export function recordingQueues(): RecordingQueues {
  const sent = Object.fromEntries(EVENT_TOPICS.map((topic) => [topic, []])) as unknown as Record<
    EventTopic,
    QueuedEvent[]
  >;
  const state: RecordingQueues = {
    producers: {} as TopicProducers,
    sent,
    all: () => EVENT_TOPICS.flatMap((topic) => sent[topic]),
    failing: false,
  };
  const producer = (topic: EventTopic): QueueProducer => ({
    sendBatch: (messages) => {
      if (state.failing) return Promise.reject(new AppError(CORE_ERRORS.unavailable));
      for (const message of messages)
        sent[topic].push(structuredClone(message.body) as QueuedEvent);
      return Promise.resolve({ metadata: { metrics: { backlogCount: 0, backlogBytes: 0 } } });
    },
  });
  state.producers = Object.freeze(
    Object.fromEntries(EVENT_TOPICS.map((topic) => [topic, producer(topic)])),
  ) as unknown as TopicProducers;
  return state;
}
