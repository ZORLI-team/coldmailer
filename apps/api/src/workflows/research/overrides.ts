/**
 * What tests replace in every research run of the isolate: the clock, the
 * vault's MASTER_KEY (the Workers tests run without the deployed secret),
 * where log lines go, the event runtime's producers, the `fetch` pages are
 * read with (a fake web), and Browser Run (a fake, or null for none).
 * Production uses the defaults: Date.now, the Worker's MASTER_KEY, logger
 * and queues, its own `fetch` and its `BROWSER` binding when it has one.
 */
import type { LogSink } from "@ce/core/logger";
import type { EventRuntimeOverrides } from "../../events/runtime.ts";
import type { BrowserQuickActions } from "../../agents/persona-builder/tools/read-pages.ts";
import type { PageFetch } from "../../features/offers/index.ts";

export interface ResearchOverrides {
  readonly now?: () => number;
  readonly masterKey?: string;
  readonly logSink?: LogSink;
  readonly runtime?: EventRuntimeOverrides;
  readonly fetch?: PageFetch;
  readonly browser?: BrowserQuickActions | null;
}

let current: ResearchOverrides = {};

export function researchOverrides(): ResearchOverrides {
  return current;
}

/** Replaces the overrides; answers the previous ones, to restore after the tests. */
export function setResearchOverrides(next: ResearchOverrides): ResearchOverrides {
  const previous = current;
  current = next;
  return previous;
}
