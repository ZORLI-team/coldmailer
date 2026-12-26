/**
 * What tests replace in every research run of the isolate: the clock, where
 * log lines go, the event runtime's producers, the `fetch` pages are read
 * with (a fake web), and Browser Run (a fake, or null for none). Production
 * uses the defaults: Date.now, the Worker's logger and queues, its own
 * `fetch` and its `BROWSER` binding when it has one.
 */
import type { LogSink } from "@ce/core/logger";
import type { EventRuntimeOverrides } from "../../events/runtime.ts";
import type { BrowserQuickActions } from "./fetch/browser.ts";
import type { PageFetch } from "../../features/offers/index.ts";
import { replaceable } from "../../platform/replaceable.ts";

export interface ResearchOverrides {
  readonly now?: () => number;
  readonly logSink?: LogSink;
  readonly runtime?: EventRuntimeOverrides;
  readonly fetch?: PageFetch;
  readonly browser?: BrowserQuickActions | null;
}

const current = replaceable<ResearchOverrides>({});

export function researchOverrides(): ResearchOverrides {
  return current.get();
}

/** Replaces the overrides; answers the previous ones, to restore after the tests. */
export const setResearchOverrides = current.replace;
