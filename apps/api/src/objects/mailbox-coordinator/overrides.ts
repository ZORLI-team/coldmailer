/**
 * What tests replace in every coordinator of the isolate: the clock, parts of
 * the event runtime (recording queues, a log sink), the vault's MASTER_KEY
 * (the Workers tests run without the deployed secret) and the random source
 * of the send spacing (a seeded one repeats a run exactly). Production uses
 * the defaults: Date.now, the Worker's queues, its MASTER_KEY and crypto.
 */
import type { EventRuntimeOverrides } from "../../events/runtime.ts";

export interface CoordinatorOverrides {
  readonly now?: () => number;
  readonly runtime?: Omit<EventRuntimeOverrides, "now">;
  readonly masterKey?: string;
  /** A number in [0, 1) for the send spacing: seeded in the stop-on-reply simulation (CR-079). */
  readonly random?: () => number;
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
