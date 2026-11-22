/**
 * The import routes' context for one request: the signed-in member, the
 * event runtime (database, clock and ids), and, for discovery, the
 * workspace's settings and vault. Reading companies needs
 * `resources.read`; importing and discovery searches need
 * `campaigns.launch` (filling the prospect list is part of running
 * campaigns: Owners, Admins and Members, not Reviewers); a provider's key
 * needs `settings.update` and a recent sign-in, like every workspace secret.
 */
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { settingsOf } from "../../../http/routes/settings/service.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { setupSecretsOf } from "../../../platform/setup/index.ts";
import { createVault } from "../../../platform/vault/index.ts";

export const RESOURCES_READ = "resources.read";
export const IMPORT_PROSPECTS = "campaigns.launch";
export const SETTINGS_READ = "settings.read";
export const SETTINGS_UPDATE = "settings.update";

export async function importsOf(c: Context<AppEnv>) {
  const member = await signedInUser(c);
  const runtime = createEventRuntime(c.env);
  return { member, runtime, db: runtime.db };
}

export async function discoveryOf(c: Context<AppEnv>) {
  const { member, runtime } = await importsOf(c);
  const { MASTER_KEY } = setupSecretsOf(c.env);
  const vault = createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now });
  return {
    member,
    account: {
      settings: settingsOf(c).forWorkspace(member.workspaceId),
      vault: vault.forWorkspace(member.workspaceId),
    },
    change: { actor: member.userId, correlationId: c.get("correlationId") },
  };
}
