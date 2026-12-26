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
import { APP_ROUTES, routeOf, type AppRoute } from "@ce/core/app-routes";
import type { RuntimeConfigResult } from "../../config/index.ts";

/** The app's origin for links, from the runtime config; null when it cannot be known. */
export function appOriginOf(config: RuntimeConfigResult): string | null {
  if (!config.ok) return config.appOrigins?.[0] ?? null;
  return config.config.appOrigins[0] ?? siblingOrigin(config.config.apiBaseUrl, "api");
}

/** The app's screens the tools link to (apps/app/src/routes). */
export const APP_PATHS = Object.freeze({
  inbox: APP_ROUTES.inbox,
  thread: (threadId: string) => `${APP_ROUTES.inbox}?thread=${threadId}`,
  /** Shared mailboxes' threads, where their waiting drafts are approved. */
  teamInbox: `${APP_ROUTES.inbox}?view=team`,
  mailboxes: APP_ROUTES.mailboxes,
  connectMailbox: APP_ROUTES.connectMailbox,
  domains: APP_ROUTES.domains,
  recordsToFix: `${APP_ROUTES.domains}#records-to-fix`,
  offers: APP_ROUTES.offers,
  offer: (id: string) => routeOf(APP_ROUTES.offer, id),
  personas: APP_ROUTES.personas,
  persona: (id: string) => routeOf(APP_ROUTES.persona, id),
  sequences: APP_ROUTES.sequences,
  sequence: (id: string) => routeOf(APP_ROUTES.sequence, id),
  companies: APP_ROUTES.companies,
  company: (id: string) => routeOf(APP_ROUTES.company, id),
  importCompanies: APP_ROUTES.importCompanies,
  campaigns: APP_ROUTES.campaigns,
  campaign: (id: string) => routeOf(APP_ROUTES.campaign, id),
  review: APP_ROUTES.review,
  reviewContact: (contactId: string) => `${APP_ROUTES.review}?contact=${contactId}`,
  results: APP_ROUTES.results,
  tasks: APP_ROUTES.tasks,
  task: (id: string) => `${APP_ROUTES.tasks}?task=${id}`,
});

/** The screen a route's decision names, with the route's own parameter in it: `/offers/{id}`. */
export function screenOf(route: AppRoute, param = "id"): string {
  return routeOf(route, `{${param}}`);
}

/** `answer` with the app screen it concerns. */
export function linked(answer: Record<string, unknown>, appUrl: string): Record<string, unknown> {
  return { ...answer, app_url: appUrl };
}
