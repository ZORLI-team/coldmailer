/**
 * Who may use the setup routes (AC-F009-3, AC-F009-4): the holder of the
 * setup code from the Worker's logs (or the SETUP_TOKEN override, D-024)
 * until the first admin signs in, and after that only a signed-in instance
 * admin. The routes are `public` in the registry because nobody can sign in
 * before setup; this check runs in each handler instead.
 *
 * A request with the code also leaves the claim cookie, so the sign-in that
 * follows in the same browser can claim the first admin; and a person who is
 * already signed in when they enter the code (they signed in without it)
 * becomes the first admin right away.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Context } from "hono";
import {
  isSetUp,
  SETUP_ERRORS,
  tokenRetired,
  setupOf,
  type Setup,
  type SetupActor,
  type StoredSetup,
} from "../../../platform/setup/index.ts";
import type { AppEnv } from "../../types.ts";
import { requireRecentSignInFor } from "../../registry.ts";
import { callerOf } from "../events/caller.ts";
import { clearSetupClaim, setSetupClaim } from "./claim-cookie.ts";

export interface SetupAccess {
  setup: Setup;
  actor: SetupActor;
  stored: StoredSetup;
}

/** The signed-in user, or null when nobody is signed in. */
async function signedInUser(c: Context<AppEnv>): Promise<string | null> {
  try {
    return (await callerOf(c)).userId;
  } catch (error) {
    if (error instanceof AppError && error.code === CORE_ERRORS.signedOut.code) return null;
    throw error;
  }
}

async function withCode(c: Context<AppEnv>, setup: Setup, token: string): Promise<SetupAccess> {
  const stored = await setup.checkToken(token);
  setSetupClaim(c, token);
  if (!isSetUp(stored.state) || stored.state.instanceAdmins.length > 0)
    return { setup, actor: { via: "token" }, stored };
  const userId = await signedInUser(c);
  if (
    userId === null ||
    !(await setup.claimFirstAdmin(userId, c.get("correlationId"), token, c.req.header("Origin")))
  )
    return { setup, actor: { via: "token" }, stored };
  clearSetupClaim(c);
  return { setup, actor: { via: "admin", userId }, stored: await setup.store.readFresh() };
}

export async function setupAccess(
  c: Context<AppEnv>,
  token: string | undefined,
  change = false,
): Promise<SetupAccess> {
  const setup = setupOf(c.env, c.get("logger"));
  if (token !== undefined) return withCode(c, setup, token);
  const { userId } = await callerOf(c);
  if (userId === null || !(await setup.isInstanceAdmin(userId)))
    throw new AppError(SETUP_ERRORS.notInstanceAdmin);
  // A change made as admin (not with the code) needs a recent sign-in (CR-139).
  if (change) await requireRecentSignInFor(c);
  return { setup, actor: { via: "admin", userId }, stored: await setup.store.readFresh() };
}

/**
 * Access to replace BuildBase's details (`POST /v1/setup/buildbase` only): as
 * `setupAccess`, and, asked for with `recover: true`, break-glass (CR-117):
 * after the first admin, when a stale
 * client secret keeps everyone from signing in, the SETUP_TOKEN secret (which
 * only someone with Cloudflare access can set) still opens this one change.
 * It is audited as `setup_token` and leaves no claim cookie.
 */
export async function buildBaseAccess(
  c: Context<AppEnv>,
  token: string | undefined,
  recover: boolean,
): Promise<SetupAccess> {
  if (token === undefined || !recover) return setupAccess(c, token, true);
  const setup = setupOf(c.env, c.get("logger"));
  if (!tokenRetired((await setup.store.readFresh()).state)) return withCode(c, setup, token);
  const stored = await setup.checkRecovery(token);
  c.get("logger").warn("setup reopened with SETUP_TOKEN to replace BuildBase's details", {
    via: "setup_token",
  });
  return { setup, actor: { via: "token" }, stored };
}

/** The setup status with the app origins this request's runtime config allows. */
export async function statusOf(c: Context<AppEnv>, access: SetupAccess) {
  const config = c.get("runtimeConfig");
  const policy = config.ok ? config.config.appOriginPolicy : (config.appOriginPolicy ?? null);
  return access.setup.status(access.stored, policy);
}

/**
 * What SETUP_TOKEN may change when it reopens setup (CR-123, SEC-4): the
 * sign-in client and the organisation API token, never the BuildBase address
 * or organisation, which decide who signs in at all.
 */
export function assertRecoveryScope(
  stored: StoredSetup,
  given: { serverUrl: string; orgId: string },
): void {
  const saved = stored.state.buildbase;
  // Until someone is the admin, first-run setup may still correct the organisation (CR-223).
  if (saved === null || stored.state.instanceAdmins.length === 0) return;
  if (saved.serverUrl.replace(/\/+$/, "") !== given.serverUrl || saved.orgId !== given.orgId)
    throw new AppError(SETUP_ERRORS.recoveryScope);
}
