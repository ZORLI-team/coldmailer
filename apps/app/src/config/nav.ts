/**
 * The app's main navigation (AC-F015-5), in the order of
 * design/screens/Main.dc.html. A feature adds or changes its own entry here
 * (the navigation registry in docs/ARCHITECTURE.md); until a feature's screen
 * exists, its entry opens a placeholder (src/routes/$section.tsx); once it
 * exists, the entry names its route in `to`, so the link opens it directly
 * (CR-057). Settings sits below the list, apart from it, as in the design.
 * Campaigns opens the campaigns (T-053); each opens its sequence.
 * Personas opens the personas (T-044); each names its offer, which opens
 * the offer's screen. Companies opens the imported companies (T-047).
 * Review opens the review queue (T-052). Results opens the results (T-054).
 * Entries marked `tab` are the phone's bottom bar (T-090, CR-114), in this
 * order, before More. Home opens `/` and takes the first tab (T-092);
 * Results stays in the menu sheet. Sequences and Offers have their own
 * entries beside Campaigns and Personas, the setup steps they serve
 * (CR-123, UI-12; the owner's approval extends AC-F015-5).
 *
 * The entries stand in groups (CR-155): the day's work first, without a
 * heading, then who and what a campaign is made of, then what sending rests
 * on. Sending domains and Do not contact have their own entries, so neither
 * hides behind another screen. Tasks is the work agents do (CR-185); on a
 * phone it is in the menu. People is everyone and where each stands (CR-204). Schedule is
 * when each person's emails go (CR-206).
 */
import type { IconName } from "@ce/ui/icons";
import { APP_ROUTES } from "@ce/core/app-routes";
import type { MessageKey } from "../messages/index.ts";

/** The groups under the day's work, each with its heading (CR-155). */
export type NavGroup = "audience" | "sending";

export interface NavEntry {
  /** The section's path segment: `/inbox` for `inbox`. */
  readonly id: string;
  readonly icon: IconName;
  readonly label: MessageKey;
  /** The built screen's route; without it the entry opens the placeholder. */
  readonly to?: BuiltScreen;
  /** One of the phone's bottom tabs (four at most; More is the fifth). */
  readonly tab?: boolean;
  /** Its group; without one it is the day's work, at the top. */
  readonly group?: NavGroup;
}

/** The sections whose screens are built. */
export type BuiltScreen =
  | "/"
  | "/inbox"
  | "/review"
  | "/tasks"
  | "/companies"
  | "/people"
  | "/campaigns"
  | "/sequences"
  | "/offers"
  | "/personas"
  | "/mailboxes"
  | "/mailboxes/domains"
  | "/campaigns/do-not-contact"
  | "/results"
  | "/schedule";

export const mainNav: readonly NavEntry[] = [
  { id: "home", icon: "activity", label: "nav.home", to: "/", tab: true },
  { id: "inbox", icon: "inbox", label: "nav.inbox", to: APP_ROUTES.inbox, tab: true },
  { id: "review", icon: "review", label: "nav.review", to: APP_ROUTES.review, tab: true },
  { id: "tasks", icon: "agentAction", label: "nav.tasks", to: APP_ROUTES.tasks },
  {
    id: "campaigns",
    icon: "campaigns",
    label: "nav.campaigns",
    to: APP_ROUTES.campaigns,
    tab: true,
  },
  { id: "schedule", icon: "meeting", label: "nav.schedule", to: APP_ROUTES.schedule },
  { id: "results", icon: "results", label: "nav.results", to: APP_ROUTES.results },
  {
    id: "companies",
    icon: "companies",
    label: "nav.companies",
    to: APP_ROUTES.companies,
    group: "audience",
  },
  { id: "people", icon: "filter", label: "nav.people", to: APP_ROUTES.people, group: "audience" },
  {
    id: "personas",
    icon: "personas",
    label: "nav.personas",
    to: APP_ROUTES.personas,
    group: "audience",
  },
  { id: "offers", icon: "draft", label: "nav.offers", to: APP_ROUTES.offers, group: "audience" },
  {
    id: "sequences",
    icon: "sequenceSteps",
    label: "nav.sequences",
    to: APP_ROUTES.sequences,
    group: "audience",
  },
  {
    id: "mailboxes",
    icon: "mailboxes",
    label: "nav.mailboxes",
    to: APP_ROUTES.mailboxes,
    group: "sending",
  },
  {
    id: "domains",
    icon: "domain",
    label: "nav.domains",
    to: APP_ROUTES.domains,
    group: "sending",
  },
  {
    id: "do-not-contact",
    icon: "verified",
    label: "nav.doNotContact",
    to: APP_ROUTES.doNotContact,
    group: "sending",
  },
];

/** The navigation in its groups, in order; the day's work has no heading. */
export const navGroups: readonly { heading: MessageKey | null; entries: readonly NavEntry[] }[] = [
  { heading: null, entries: mainNav.filter((entry) => entry.group === undefined) },
  { heading: "nav.audience", entries: mainNav.filter((entry) => entry.group === "audience") },
  { heading: "nav.sending", entries: mainNav.filter((entry) => entry.group === "sending") },
];

export function navEntry(id: string): NavEntry | undefined {
  return mainNav.find((entry) => entry.id === id);
}

/**
 * The entry a screen belongs to: the one whose path is the longest start of
 * the screen's, so /mailboxes/domains is Sending domains and not Mailboxes.
 */
export function navEntryOf(pathname: string): NavEntry | undefined {
  const covers = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  return mainNav
    .map((entry) => ({ entry, path: entry.to ?? `/${entry.id}` }))
    .filter(({ path }) => covers(path))
    .sort((one, other) => other.path.length - one.path.length)[0]?.entry;
}
