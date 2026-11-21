/**
 * Starting an OAuth connection (AC-F018-1): the member picks a usable
 * provider app (their workspace's or the instance's) and whether the mailbox
 * is private or shared; a one-time state with a PKCE verifier is saved for
 * OAUTH_STATE_TTL_SECONDS, and the app sends them to the provider's sign-in
 * page at the address the connector builds.
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { isWorkspaceActive } from "../../../platform/provisioning/directory.ts";
import type { MailboxesContext } from "../context.ts";
import { MAILBOX_ERRORS } from "../errors.ts";
import type { Actor, Visibility } from "../model.ts";
import { usableApp } from "./app.ts";
import { authorizationUrlSchema } from "./connector.ts";
import { issueState } from "./state.ts";

export interface StartRequest {
  readonly actor: Actor;
  readonly providerAppId: Id<"app">;
  readonly visibility: Visibility;
  /** The app origin to send the person back to. */
  readonly returnTo: string;
}

export async function startOAuth(
  context: MailboxesContext,
  request: StartRequest,
): Promise<{ authorizationUrl: string }> {
  const { actor } = request;
  const { runtime, kv } = context;
  if (!(await isWorkspaceActive(runtime.db, actor.workspaceId)))
    throw new AppError(MAILBOX_ERRORS.workspaceInactive);
  const app = await usableApp(context, actor.workspaceId, request.providerAppId);
  const { state, codeChallenge } = await issueState(
    kv,
    {
      workspaceId: actor.workspaceId,
      userId: actor.userId,
      provider: app.provider,
      providerAppId: app.id,
      providerAppScope: app.scope,
      visibility: request.visibility,
      returnTo: request.returnTo,
      correlationId: actor.correlationId,
    },
    runtime.now(),
  );
  const url = app.connector.authorizationUrl({
    clientId: app.row.clientId,
    tenantId: app.row.tenantId,
    redirectUri: context.redirectUri,
    state,
    codeChallenge,
  });
  return {
    authorizationUrl: parseWith(authorizationUrlSchema, url, {
      source: "authorization URL",
      error: MAILBOX_ERRORS.providerFailed,
    }),
  };
}
