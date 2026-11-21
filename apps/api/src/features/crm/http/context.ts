/**
 * The CRM routes' context for one request: the signed-in member, the event
 * runtime, and the workspace's settings and vault. Reading the CRMs needs
 * `settings.read`; a key needs `settings.update` and a recent sign-in, like
 * every workspace secret; importing do-not-contact domains needs
 * `campaigns.launch`, as the CSV import does.
 */
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { settingsOf } from "../../../http/routes/settings/service.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { setupSecretsOf } from "../../../platform/setup/index.ts";
import { createVault } from "../../../platform/vault/index.ts";

export const SETTINGS_READ = "settings.read";
export const SETTINGS_UPDATE = "settings.update";
export const CAMPAIGNS_LAUNCH = "campaigns.launch";

export async function crmOf(c: Context<AppEnv>) {
  const member = await signedInUser(c);
  const runtime = createEventRuntime(c.env);
  const { MASTER_KEY } = setupSecretsOf(c.env);
  const vault = createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now });
  return {
    member,
    db: runtime.db,
    account: {
      settings: settingsOf(c).forWorkspace(member.workspaceId),
      vault: vault.forWorkspace(member.workspaceId),
    },
    change: { actor: member.userId, correlationId: c.get("correlationId") },
  };
}
