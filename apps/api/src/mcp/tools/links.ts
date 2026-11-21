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
 * `apps/app/worker/app-config.ts`); null when neither is known, and then
 * `app_url` is the path alone.
 */
import type { RuntimeConfigResult } from "../../config/index.ts";

const API_PART = "api";
const APP_PART = "app";

/** The app's origin guessed from the API's: the first label's last `api` part becomes `app`. */
export function siblingAppOrigin(apiBaseUrl: string): string | null {
  if (!URL.canParse(apiBaseUrl)) return null;
  const url = new URL(apiBaseUrl);
  if (url.protocol !== "https:" || url.port !== "") return null;
  const [first = "", ...rest] = url.hostname.split(".");
  const parts = first.split("-");
  const index = parts.lastIndexOf(API_PART);
  if (index < 0 || rest.length === 0) return null;
  parts[index] = APP_PART;
  return `https://${[parts.join("-"), ...rest].join(".")}`;
}

/** The app's origin for links, from the runtime config; null when it cannot be known. */
export function appOriginOf(config: RuntimeConfigResult): string | null {
  if (!config.ok) return config.appOrigins?.[0] ?? null;
  return config.config.appOrigins[0] ?? siblingAppOrigin(config.config.apiBaseUrl);
}

/** The app's screens the tools link to (apps/app/src/routes). */
export const APP_PATHS = Object.freeze({
  inbox: "/inbox",
  thread: (threadId: string) => `/inbox?thread=${threadId}`,
  mailboxes: "/mailboxes",
  connectMailbox: "/mailboxes/connect",
  domains: "/mailboxes/domains",
  offers: "/offers",
  offer: (id: string) => `/offers/${id}`,
  personas: "/personas",
  persona: (id: string) => `/personas/${id}`,
  sequences: "/sequences",
  sequence: (id: string) => `/sequences/${id}`,
  companies: "/companies",
  company: (id: string) => `/companies/${id}`,
  importCompanies: "/companies/import",
  discovery: "/settings/discovery",
  campaigns: "/campaigns",
  campaign: (id: string) => `/campaigns/${id}`,
  review: "/review",
  reviewContact: (contactId: string) => `/review?contact=${contactId}`,
  results: "/results",
});

/** `answer` with the app screen it concerns. */
export function linked(answer: Record<string, unknown>, appUrl: string): Record<string, unknown> {
  return { ...answer, app_url: appUrl };
}
