/**
 * Paths anyone may open without signing in, shown without the app's
 * navigation: sign-in, first-run setup, the error pages and, in development,
 * the UI gallery. Every other path needs a session (AC-F015-3).
 */
import { APP_ROUTES } from "@ce/core/app-routes";

export const SIGN_IN_PATH = APP_ROUTES.signIn;
export const SETUP_PATH = APP_ROUTES.setup;
/** Home's section name, first in the navigation; `/home` opens `/`, where Home lives (T-092). */
export const HOME_SECTION = "home";

const ERROR_PATHS = ["/401", "/403", "/404", "/500", "/503"];

/** Open before first-run setup too (AC-F009-1): setup itself and the error pages. */
const OPEN_BEFORE_SETUP: ReadonlySet<string> = new Set([SETUP_PATH, ...ERROR_PATHS]);

const PUBLIC: ReadonlySet<string> = new Set([SIGN_IN_PATH, ...OPEN_BEFORE_SETUP, "/dev/gallery"]);

function normalise(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

export function isPublicPath(pathname: string): boolean {
  return PUBLIC.has(normalise(pathname));
}

export function isOpenBeforeSetup(pathname: string): boolean {
  return OPEN_BEFORE_SETUP.has(normalise(pathname));
}
