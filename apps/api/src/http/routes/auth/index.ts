/**
 * Sign-in and sessions (F-011): `POST /v1/auth/verify`, `GET /v1/auth/session`,
 * `GET /v1/auth/access` (CR-123) and `POST /v1/auth/signout`, and the guards and caller resolver that
 * `src/http/routes/index.ts` installs for every other route.
 */
import type { ApiRoute } from "../../registry.ts";
import { readAccessRoute } from "./access.ts";
import { readSessionRoute } from "./session.ts";
import { signOutRoute } from "./signout.ts";
import { verifySignInRoute } from "./verify.ts";

export { SESSION_COOKIE } from "./cookie.ts";
export { currentSession, facadeFor } from "./current.ts";
export {
  isInstancePermission,
  permissionMiddleware,
  recentSignInMiddleware,
  requirePermission,
  requireRecentSignIn,
  sessionCaller,
} from "./guards.ts";

export const authRoutes: readonly ApiRoute[] = [
  verifySignInRoute,
  readSessionRoute,
  readAccessRoute,
  signOutRoute,
];
