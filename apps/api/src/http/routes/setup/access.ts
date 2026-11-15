/**
 * Who may use the setup routes (AC-F009-3, AC-F009-4): the holder of
 * SETUP_TOKEN until the first admin signs in, and after that only a signed-in
 * instance admin. The routes are `public` in the registry because nobody can
 * sign in before setup; this check runs in each handler instead.
 */
import { AppError } from "@ce/core/errors";
import type { Context } from "hono";
import {
  SETUP_ERRORS,
  setupOf,
  type Setup,
  type SetupActor,
  type StoredSetup,
} from "../../../platform/setup/index.ts";
import type { AppEnv } from "../../types.ts";
import { callerOf } from "../events/caller.ts";

export interface SetupAccess {
  setup: Setup;
  actor: SetupActor;
  stored: StoredSetup;
}

export async function setupAccess(
  c: Context<AppEnv>,
  token: string | undefined,
): Promise<SetupAccess> {
  const setup = setupOf(c.env, c.get("logger"));
  if (token !== undefined)
    return { setup, actor: { via: "token" }, stored: await setup.checkToken(token) };
  const caller = await callerOf(c);
  if (caller.userId === null || !(await setup.isInstanceAdmin(caller.userId)))
    throw new AppError(SETUP_ERRORS.notInstanceAdmin);
  return {
    setup,
    actor: { via: "admin", userId: caller.userId },
    stored: await setup.store.readFresh(),
  };
}
