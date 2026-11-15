/**
 * The app's main navigation (AC-F015-5), in the order of
 * design/screens/Main.dc.html. A feature adds or changes its own entry here
 * (the navigation registry in docs/ARCHITECTURE.md); until a feature's screen
 * exists, its entry opens a placeholder (src/routes/$section.tsx). Settings
 * sits below the list, apart from it, as in the design.
 */
import type { IconName } from "@ce/ui/icons";
import type { MessageKey } from "../messages/index.ts";

export interface NavEntry {
  /** The section's path segment: `/inbox` for `inbox`. */
  readonly id: string;
  readonly icon: IconName;
  readonly label: MessageKey;
}

export const mainNav: readonly NavEntry[] = [
  { id: "inbox", icon: "inbox", label: "nav.inbox" },
  { id: "review", icon: "review", label: "nav.review" },
  { id: "companies", icon: "companies", label: "nav.companies" },
  { id: "campaigns", icon: "campaigns", label: "nav.campaigns" },
  { id: "personas", icon: "personas", label: "nav.personas" },
  { id: "mailboxes", icon: "mailboxes", label: "nav.mailboxes" },
  { id: "results", icon: "results", label: "nav.results" },
];

export function navEntry(id: string): NavEntry | undefined {
  return mainNav.find((entry) => entry.id === id);
}
