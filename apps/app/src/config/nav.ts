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
 */
import type { IconName } from "@ce/ui/icons";
import type { MessageKey } from "../messages/index.ts";

export interface NavEntry {
  /** The section's path segment: `/inbox` for `inbox`. */
  readonly id: string;
  readonly icon: IconName;
  readonly label: MessageKey;
  /** The built screen's route; without it the entry opens the placeholder. */
  readonly to?: BuiltScreen;
  /** One of the phone's bottom tabs (four at most; More is the fifth). */
  readonly tab?: boolean;
}

/** The sections whose screens are built. */
export type BuiltScreen =
  | "/"
  | "/inbox"
  | "/review"
  | "/companies"
  | "/campaigns"
  | "/sequences"
  | "/offers"
  | "/personas"
  | "/mailboxes"
  | "/results";

export const mainNav: readonly NavEntry[] = [
  { id: "home", icon: "activity", label: "nav.home", to: "/", tab: true },
  { id: "inbox", icon: "inbox", label: "nav.inbox", to: "/inbox", tab: true },
  { id: "review", icon: "review", label: "nav.review", to: "/review", tab: true },
  { id: "companies", icon: "companies", label: "nav.companies", to: "/companies" },
  { id: "campaigns", icon: "campaigns", label: "nav.campaigns", to: "/campaigns", tab: true },
  { id: "sequences", icon: "sequenceSteps", label: "nav.sequences", to: "/sequences" },
  { id: "personas", icon: "personas", label: "nav.personas", to: "/personas" },
  { id: "offers", icon: "draft", label: "nav.offers", to: "/offers" },
  { id: "mailboxes", icon: "mailboxes", label: "nav.mailboxes", to: "/mailboxes" },
  { id: "results", icon: "results", label: "nav.results", to: "/results" },
];

export function navEntry(id: string): NavEntry | undefined {
  return mainNav.find((entry) => entry.id === id);
}
