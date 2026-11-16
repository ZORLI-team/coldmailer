/**
 * The app's main navigation (AC-F015-5), in the order of
 * design/screens/Main.dc.html. A feature adds or changes its own entry here
 * (the navigation registry in docs/ARCHITECTURE.md); until a feature's screen
 * exists, its entry opens a placeholder (src/routes/$section.tsx); once it
 * exists, the entry names its route in `to`, so the link opens it directly
 * (CR-057). Settings sits below the list, apart from it, as in the design.
 * Campaigns opens the sequences, as the design's Campaigns opens the
 * campaign sequence, until campaigns have their own screen (T-053).
 * Personas opens the personas (T-044); each names its offer, which opens
 * the offer's screen. Companies opens the imported companies (T-047).
 * Review opens the review queue (T-052).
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
}

/** The sections whose screens are built. */
export type BuiltScreen =
  "/inbox" | "/review" | "/companies" | "/sequences" | "/offers" | "/personas" | "/mailboxes";

export const mainNav: readonly NavEntry[] = [
  { id: "inbox", icon: "inbox", label: "nav.inbox", to: "/inbox" },
  { id: "review", icon: "review", label: "nav.review", to: "/review" },
  { id: "companies", icon: "companies", label: "nav.companies", to: "/companies" },
  { id: "campaigns", icon: "campaigns", label: "nav.campaigns", to: "/sequences" },
  { id: "personas", icon: "personas", label: "nav.personas", to: "/personas" },
  { id: "mailboxes", icon: "mailboxes", label: "nav.mailboxes", to: "/mailboxes" },
  { id: "results", icon: "results", label: "nav.results" },
];

export function navEntry(id: string): NavEntry | undefined {
  return mainNav.find((entry) => entry.id === id);
}
