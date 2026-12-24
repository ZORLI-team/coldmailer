/**
 * Where a tool's answer points a person in the app (T-089, CR-112): every
 * write tool answers `app_url`, the screen its change concerns, and the
 * link-only tools answer the screen where a person does what an agent may
 * not (connect a mailbox with a password, launch or resume a campaign,
 * approve reviewed contacts or a reply).
 *
 * The app's origin is the first app origin saved in setup or set in
 * APP_ORIGINS, else the API's own address with its `api` part swapped for
 * `app`, the inverse of how the App Worker finds its API (D-024,
 * `@ce/core/deployment`); null when neither is known, and then
 * `app_url` is the path alone.
 */
import { siblingOrigin } from "@ce/core/deployment";
import type { RuntimeConfigResult } from "../../config/index.ts";

/** The app's origin for links, from the runtime config; null when it cannot be known. */
export function appOriginOf(config: RuntimeConfigResult): string | null {
  if (!config.ok) return config.appOrigins?.[0] ?? null;
  return config.config.appOrigins[0] ?? siblingOrigin(config.config.apiBaseUrl, "api");
}

/** The app's screens the tools link to (apps/app/src/routes). */
export const APP_PATHS = Object.freeze({
  inbox: "/inbox",
  thread: (threadId: string) => `/inbox?thread=${threadId}`,
  /** Shared mailboxes' threads, where their waiting drafts are approved. */
  teamInbox: "/inbox?view=team",
  mailboxes: "/mailboxes",
  connectMailbox: "/mailboxes/connect",
  domains: "/mailboxes/domains",
  recordsToFix: "/mailboxes/domains#records-to-fix",
  offers: "/offers",
  offer: (id: string) => `/offers/${id}`,
  personas: "/personas",
  persona: (id: string) => `/personas/${id}`,
  sequences: "/sequences",
  sequence: (id: string) => `/sequences/${id}`,
  companies: "/companies",
  company: (id: string) => `/companies/${id}`,
  importCompanies: "/companies/import",
  campaigns: "/campaigns",
  campaign: (id: string) => `/campaigns/${id}`,
  review: "/review",
  reviewContact: (contactId: string) => `/review?contact=${contactId}`,
  results: "/results",
  tasks: "/tasks",
  task: (id: string) => `/tasks?task=${id}`,
});

/** `answer` with the app screen it concerns. */
export function linked(answer: Record<string, unknown>, appUrl: string): Record<string, unknown> {
  return { ...answer, app_url: appUrl };
}
