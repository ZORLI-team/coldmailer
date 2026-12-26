/**
 * One token refresh (AC-F021-1, docs/REFERENCE.md Token lifecycle). Before
 * anything else it asks whether the mailbox's workspace is still active
 * (AC-F012-2): an archived workspace stops the coordinator. Then it reads the
 * issuing provider app, its client secret and the mailbox's refresh token
 * from the vault, asks the provider's refresher, and acts on the answer:
 *
 * - refreshed: the new access token (and a rotated refresh token) replace
 *   the saved ones; `credential.refreshed`;
 * - invalid_grant: Reconnect needed and sends paused; `credential.revoked`;
 * - invalid_client: the provider app is marked Broken (`provider_app.broken`,
 *   once) and the mailbox is Degraded until an admin fixes the app;
 * - a 429, 5xx or timeout: a failure row for the app's health, retried along
 *   RETRY_DELAYS_SECONDS, Degraded after TOKEN_REFRESH_DEGRADED_AFTER.
 *
 * Logs carry ids and codes only, never a token or secret.
 */
import { toAppError } from "@ce/core/errors";
import { isId } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  findApp,
  markProviderAppBroken,
  recordRefreshFailure,
  secretNameOf,
  type ProviderAppRow,
} from "../../features/provider-apps/index.ts";
import { isWorkspaceActive } from "../../platform/provisioning/index.ts";
import type { Vault } from "../../platform/vault/index.ts";
import { refreshOutcomeSchema, type RefreshOutcome, type TokenRefreshers } from "./refresher.ts";
import type { CoordinatorState } from "./state.ts";
import { COORDINATOR_ACTOR, readMailboxToken, saveMailboxTokens } from "./tokens.ts";
import { failed, revoked, stopped, succeeded, type TransitionContext } from "./transitions.ts";

export interface RefreshContext extends TransitionContext {
  readonly vault: Vault;
  readonly refreshers: TokenRefreshers;
}

function isUsableFor(app: ProviderAppRow | null, state: CoordinatorState): app is ProviderAppRow {
  return (
    app !== null &&
    app.provider === state.provider &&
    app.disabledAt === null &&
    app.brokenAt === null
  );
}

async function askRefresher(
  context: RefreshContext,
  state: CoordinatorState,
  app: ProviderAppRow,
  refreshToken: string,
): Promise<RefreshOutcome | null> {
  const refresher = context.refreshers.get(state.provider);
  if (refresher === null) {
    context.logger.warn("no token refresher for the provider", { provider: state.provider });
    return null;
  }
  try {
    const appVault =
      state.providerAppScope === "instance"
        ? context.vault.forInstance()
        : context.vault.forWorkspace(state.workspaceId);
    const clientSecret = await appVault.get(secretNameOf(state.providerAppId));
    const answer = await refresher.refresh({
      provider: state.provider,
      clientId: app.clientId,
      clientSecret: clientSecret.reveal(),
      refreshToken,
      scopes: state.scopes,
    });
    return parseWith(refreshOutcomeSchema, answer, { source: "token refresh answer" });
  } catch (error) {
    const { code, kind } = toAppError(error);
    context.logger.warn("token refresh could not be attempted", { code, kind });
    return null;
  }
}

async function markBroken(context: RefreshContext, state: CoordinatorState): Promise<void> {
  const { cause, runtime } = context;
  await markProviderAppBroken(runtime, context.logger, {
    providerAppId: state.providerAppId,
    account: state.providerAppScope === "instance" ? null : state.workspaceId,
    actor: COORDINATOR_ACTOR,
    correlationId: isId(cause.correlationId, "cor") ? cause.correlationId : runtime.newId("cor"),
    causationId: cause.causationId,
  });
}

/**
 * Refreshes the mailbox's token and answers its next state; null, with
 * nothing changed, when `still` says its credentials changed meanwhile.
 */
export async function refreshCredential(
  context: RefreshContext,
  state: CoordinatorState,
  still: () => Promise<boolean> = () => Promise.resolve(true),
): Promise<CoordinatorState | null> {
  const { runtime } = context;
  const { db } = runtime;
  if (!(await isWorkspaceActive(db, state.workspaceId))) return stopped(context, state);

  const account = state.providerAppScope === "instance" ? null : state.workspaceId;
  const app = await findApp(db, account, state.providerAppId);
  if (!isUsableFor(app, state))
    return failed(context, state, "provider_app_unusable", { degradeNow: true });

  const mailboxVault = context.vault.forWorkspace(state.workspaceId);
  const refreshToken = await readMailboxToken(mailboxVault, state.mailboxId, "refreshToken");
  if (refreshToken === null) return revoked(context, state, "refresh_token_missing");

  const outcome = await askRefresher(context, state, app, refreshToken.reveal());
  // The answer is about credentials the mailbox no longer uses (CR-220).
  if (!(await still())) return null;
  if (outcome === null) return failed(context, state, "unavailable", { degradeNow: false });

  switch (outcome.kind) {
    case "refreshed": {
      await saveMailboxTokens(
        mailboxVault,
        state.mailboxId,
        { accessToken: outcome.accessToken, refreshToken: outcome.refreshToken },
        { actor: COORDINATOR_ACTOR, correlationId: context.cause.correlationId },
      );
      return succeeded(context, state, {
        expiresAt: runtime.now() + outcome.expiresInSeconds * MS_PER_SECOND,
        refreshTokenRotated: outcome.refreshToken !== null,
      });
    }
    case "invalid_grant":
      return revoked(context, state, "invalid_grant");
    case "invalid_client":
      await markBroken(context, state);
      return failed(context, state, "invalid_client", { degradeNow: true });
    case "transient":
      return failed(context, state, outcome.reason, {
        degradeNow: false,
        record: recordRefreshFailure(db, app, state.mailboxId, runtime.now()),
      });
  }
}
