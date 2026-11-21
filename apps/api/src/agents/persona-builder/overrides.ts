/**
 * What tests replace in every persona agent of the isolate: the clock, the
 * vault's MASTER_KEY (the Workers tests run without the deployed secret),
 * where log lines go, and Browser Run (a fake, or null for none, so the
 * Worker's own `fetch` reads pages). Production uses the defaults:
 * Date.now, the Worker's MASTER_KEY and logger, and its `BROWSER` binding.
 */
import type { LogSink } from "@ce/core/logger";
import type { BrowserQuickActions } from "./tools/read-pages.ts";

export interface PersonaBuilderOverrides {
  readonly now?: () => number;
  readonly masterKey?: string;
  readonly logSink?: LogSink;
  readonly browser?: BrowserQuickActions | null;
}

let current: PersonaBuilderOverrides = {};

export function personaBuilderOverrides(): PersonaBuilderOverrides {
  return current;
}

/** Replaces the overrides; answers the previous ones, to restore after the tests. */
export function setPersonaBuilderOverrides(next: PersonaBuilderOverrides): PersonaBuilderOverrides {
  const previous = current;
  current = next;
  return previous;
}
