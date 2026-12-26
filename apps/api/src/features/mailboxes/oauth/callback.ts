/**
 * The OAuth callback (AC-F018-1): the provider sends the person back with the
 * state and a code. The state is taken once (unknown, used or expired: 400);
 * the code is exchanged with the PKCE verifier through the provider's
 * connector, which also reads the account's address; then the mailbox is
 * connected (or reconnected) with the issuing provider app recorded on it.
 *
 * Whatever happens after the state is taken, the person goes back to the app
 * that started: with the mailbox, or with the problem's code. Tokens that
 * were issued for a mailbox that cannot be connected here (its address is in
 * another workspace, for instance) are revoked at the provider again.
 */
import { AppError, toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { MS_PER_SECOND } from "@ce/core/time";
import { markProviderAppBroken } from "../../provider-apps/index.ts";
import { connectMailbox, type Connection } from "../connect.ts";
import type { MailboxesContext } from "../context.ts";
import { MAILBOX_ERRORS } from "../errors.ts";
import { normalizeAddress } from "../model.ts";
import { findByAddress } from "../store.ts";
import { clientSecretOf, usableApp, type UsableApp } from "./app.ts";
import { exchangeOutcomeSchema, type ExchangeOutcome } from "./connector.ts";
import { takeState, type OAuthState } from "./state.ts";
import { revokeQuietly } from "./revoke.ts";

export interface CallbackQuery {
  readonly state?: string | undefined;
  readonly code?: string | undefined;
  /** Set by the provider when the person declined or the request was refused. */
  readonly error?: string | undefined;
}

export type CallbackResult =
  | { readonly returnTo: string; readonly mailboxId: Id<"mbx">; readonly reconnect: boolean }
  | { readonly returnTo: string; readonly problem: string };

type Exchanged = Extract<ExchangeOutcome, { kind: "exchanged" }>;

async function exchange(
  context: MailboxesContext,
  stored: OAuthState,
  app: UsableApp,
  code: string,
  clientSecret: string,
): Promise<Exchanged> {
  let answer: unknown;
  try {
    answer = await app.connector.exchangeCode({
      clientId: app.row.clientId,
      clientSecret,
      redirectUri: context.redirectUri,
      code,
      codeVerifier: stored.codeVerifier,
    });
  } catch (error) {
    throw new AppError(MAILBOX_ERRORS.providerFailed, { cause: error });
  }
  const outcome = parseWith(exchangeOutcomeSchema, answer, {
    source: "code exchange",
    error: MAILBOX_ERRORS.providerFailed,
  });
  if (outcome.kind === "exchanged") return outcome;
  if (outcome.kind === "invalid_grant") throw new AppError(MAILBOX_ERRORS.accessDenied);
  if (outcome.kind === "invalid_client") {
    await markProviderAppBroken(context.runtime, context.logger, {
      providerAppId: app.id,
      account: app.scope === "instance" ? null : stored.workspaceId,
      actor: stored.userId,
      correlationId: stored.correlationId,
    });
    throw new AppError(MAILBOX_ERRORS.providerAppUnusable, { details: { providerAppId: app.id } });
  }
  throw new AppError(MAILBOX_ERRORS.providerFailed, { details: { reason: outcome.reason } });
}

function connectionOf(
  context: MailboxesContext,
  stored: OAuthState,
  app: UsableApp,
  tokens: Exchanged,
): Connection {
  return {
    actor: {
      workspaceId: stored.workspaceId,
      userId: stored.userId,
      correlationId: stored.correlationId,
    },
    visibility: stored.visibility,
    address: normalizeAddress(tokens.address),
    displayName: tokens.displayName,
    provider: app.provider,
    app: { id: app.id, scope: app.scope },
    credential: {
      kind: "oauth",
      scopes: tokens.scopes,
      expiresAt: context.runtime.now() + tokens.expiresInSeconds * MS_PER_SECOND,
    },
    secrets: {
      kind: "oauth",
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    },
  };
}

/**
 * A provider revokes the whole grant for the person and app, so revoking
 * the new tokens would also cut off a connected mailbox on the same grant
 * (CR-139): one in this workspace with this address and app, or, for an
 * instance app, one in another workspace this request cannot see.
 */
async function grantMayBeShared(
  context: MailboxesContext,
  stored: OAuthState,
  app: UsableApp,
  address: string,
): Promise<boolean> {
  if (app.scope === "instance") return true;
  const existing = await findByAddress(
    context.runtime.db,
    stored.workspaceId,
    normalizeAddress(address),
  );
  return existing !== null && existing.providerAppId === app.id;
}

async function complete(
  context: MailboxesContext,
  stored: OAuthState,
  query: CallbackQuery,
): Promise<{ mailboxId: Id<"mbx">; reconnect: boolean }> {
  if (query.error !== undefined || query.code === undefined)
    throw new AppError(MAILBOX_ERRORS.accessDenied);
  const app = await usableApp(context, stored.workspaceId, stored.providerAppId);
  const clientSecret = await clientSecretOf(context, app, stored.workspaceId);
  const tokens = await exchange(context, stored, app, query.code, clientSecret);
  try {
    // Google has a checkbox for each permission: without all, it could not read or send (CR-221).
    if (!app.connector.requiredScopes.every((scope) => tokens.scopes.includes(scope)))
      throw new AppError(MAILBOX_ERRORS.accessDenied);
    const { mailbox, reconnect } = await connectMailbox(
      context,
      connectionOf(context, stored, app, tokens),
    );
    return { mailboxId: mailbox.id as Id<"mbx">, reconnect };
  } catch (error) {
    if (await grantMayBeShared(context, stored, app, tokens.address)) {
      context.logger.warn("new tokens kept: a connected mailbox may share their grant", {
        code: toAppError(error).code,
      });
      throw error;
    }
    await revokeQuietly(context, app.connector, {
      clientId: app.row.clientId,
      clientSecret,
      token: tokens.refreshToken,
    });
    throw error;
  }
}

/** Completes the flow the state names; throws only when the state itself is invalid. */
export async function completeOAuth(
  context: MailboxesContext,
  query: CallbackQuery,
  browserUserId: string | null,
): Promise<CallbackResult> {
  if (query.state === undefined) throw new AppError(MAILBOX_ERRORS.stateInvalid);
  const stored = await takeState(context.kv, query.state, context.runtime.now());
  // Only the person who started may finish: a consent link sent to someone else must not
  // connect their mailbox into the sender's workspace (CR-123, SEC-2).
  if (browserUserId !== stored.userId) {
    context.logger.warn("mailbox not connected", { code: MAILBOX_ERRORS.otherPerson.code });
    return { returnTo: stored.returnTo, problem: MAILBOX_ERRORS.otherPerson.code };
  }
  try {
    return { returnTo: stored.returnTo, ...(await complete(context, stored, query)) };
  } catch (error) {
    const { code, kind } = toAppError(error);
    context.logger.warn("mailbox not connected", { code, kind });
    return { returnTo: stored.returnTo, problem: code };
  }
}
