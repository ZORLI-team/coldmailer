/**
 * Screens a phone shows on their own, without the bottom tab bar (CR-118;
 * board MobileThread): an open inbox thread, so its sticky approve bar has
 * the bottom of the screen. Its "Back to conversations" link and the top
 * bar's menu stay the ways out.
 */
export function isFocusScreen(location: {
  pathname: string;
  search: Readonly<Record<string, unknown>>;
}): boolean {
  const thread = location.search["thread"];
  return location.pathname === "/inbox" && typeof thread === "string" && thread !== "";
}
