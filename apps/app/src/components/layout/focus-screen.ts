import { APP_ROUTES } from "@ce/core/app-routes";
/**
 * Screens a phone shows on their own, without the bottom tab bar (CR-118;
 * board MobileThread): an open inbox thread, so its sticky approve bar has
 * the bottom of the screen, and the wizards (new campaign, connect a
 * mailbox), so their Back and Next footer does (CR-123, UI-8). The top bar's
 * menu and each screen's own way back stay the ways out.
 */

/** The wizards, shown without the tab bar. */
const WIZARDS: ReadonlySet<string> = new Set([APP_ROUTES.newCampaign, APP_ROUTES.connectMailbox]);
export function isFocusScreen(location: {
  pathname: string;
  search: Readonly<Record<string, unknown>>;
}): boolean {
  if (WIZARDS.has(location.pathname.replace(/\/+$/, ""))) return true;
  const thread = location.search["thread"];
  return location.pathname === APP_ROUTES.inbox && typeof thread === "string" && thread !== "";
}
