/**
 * What tests replace in every coordinator of the isolate: the clock, parts of
 * the event runtime (recording queues, a log sink) and the vault's
 * MASTER_KEY (the Workers tests run without the deployed secret). Production
 * uses the defaults: Date.now, the Worker's queues and its MASTER_KEY.
 */
import type { EventRuntimeOverrides } from "../../events/runtime.ts";

export interface CoordinatorOverrides {
  readonly now?: () => number;
  readonly runtime?: Omit<EventRuntimeOverrides, "now">;
  readonly masterKey?: string;
}

let current: CoordinatorOverrides = {};

export function coordinatorOverrides(): CoordinatorOverrides {
  return current;
}

/** Replaces the overrides; answers the previous ones, to restore after the tests. */
export function setCoordinatorOverrides(next: CoordinatorOverrides): CoordinatorOverrides {
  const previous = current;
  current = next;
  return previous;
}
