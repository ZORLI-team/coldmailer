/**
 * The route guard, run before every navigation:
 * - before first-run setup only setup and the error pages open (AC-F009-1);
 * - a page that needs a session sends a signed-out visitor to sign in and
 *   remembers where they were going (AC-F015-3);
 * - an API that still waits for setup sends everyone to the setup page.
 */
import { isApiError } from "@ce/client";
import { redirect } from "@tanstack/react-router";
import {
  isOpenBeforeSetup,
  isPublicPath,
  SETUP_PATH,
  SIGN_IN_PATH,
} from "../config/public-paths.ts";
import { SETUP_REQUIRED } from "./deployment.ts";
import type { RouterContext } from "./router.ts";

export interface GuardedLocation {
  pathname: string;
  /** The path with its search and hash, to come back to after signing in. */
  href: string;
}

export async function guardRoute(
  context: Pick<RouterContext, "deployment" | "session">,
  location: GuardedLocation,
): Promise<void> {
  if (context.deployment.status === "setup") {
    if (!isOpenBeforeSetup(location.pathname)) redirect({ to: SETUP_PATH, throw: true });
    return;
  }
  if (isPublicPath(location.pathname)) return;
  try {
    const session = await context.session.get();
    if (session === null)
      redirect({ to: SIGN_IN_PATH, search: { redirect: location.href }, throw: true });
  } catch (error) {
    if (isApiError(error, SETUP_REQUIRED)) redirect({ to: SETUP_PATH, throw: true });
    throw error;
  }
}
