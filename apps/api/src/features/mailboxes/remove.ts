/**
 * Removing a mailbox (AC-F018-4), by its owner: its coordinator stops (no
 * more refreshes, sync or sends), its OAuth tokens are revoked at the
 * provider when the provider answers, every secret is wiped from the vault,
 * and the mailbox is marked removed, its credential and ownership rows
 * deleted, with an audit entry and `credential.removed`, in one batch. Its
 * address may then be connected again, here or in another workspace.
 *
 * Enrolments do not exist yet: the sequence engine (T-039) moves a removed
 * mailbox's enrolments to another pool mailbox, or pauses them, when it
 * handles `credential.removed` (CR-041).
 */
import { AppError, CORE_ERRORS, toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { and, eq, mailboxAppLinks, mailboxCredentials, mailboxes, resourceScopes } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import { readMailboxToken } from "../../objects/mailbox-coordinator/tokens.ts";
import { PLAN_LIMITS, workerBilling } from "../../platform/billing/index.ts";
import { findResource } from "../../platform/ownership/index.ts";
import { findApp, secretNameOf } from "../provider-apps/index.ts";
import type { MailboxesContext } from "./context.ts";
import { MAILBOX_ERRORS } from "./errors.ts";
import { MAILBOX_RESOURCE, type Actor } from "./model.ts";
import { revokeQuietly } from "./oauth/revoke.ts";
import { auditEntry, mailboxEvent } from "./records.ts";
import { wipeSecrets } from "./secrets.ts";
import { findCredential, findMailbox, type MailboxRow } from "./store.ts";

export interface Removed {
  readonly mailboxId: Id<"mbx">;
  readonly revokedAtProvider: boolean;
}

/** Revokes the mailbox's refresh token (else its access token) through the issuing app. */
async function revokeAtProvider(
  context: MailboxesContext,
  mailbox: MailboxRow,
  workspaceId: Id<"ws">,
): Promise<boolean> {
  if (mailbox.provider === "smtp" || mailbox.providerAppId === null) return false;
  const connector = context.connectors.get(mailbox.provider);
  const account = mailbox.providerAppScope === "instance" ? null : workspaceId;
  const appId = mailbox.providerAppId as Id<"app">;
  const app = await findApp(context.runtime.db, account, appId);
  if (connector === null || app === null) return false;
  const id = mailbox.id as Id<"mbx">;
  const vault = context.vault.forWorkspace(workspaceId);
  const token =
    (await readMailboxToken(vault, id, "refreshToken")) ??
    (await readMailboxToken(vault, id, "accessToken"));
  if (token === null) return false;
  const appVault =
    account === null ? context.vault.forInstance() : context.vault.forWorkspace(account);
  return revokeQuietly(context, connector, {
    clientId: app.clientId,
    clientSecret: (await appVault.get(secretNameOf(appId))).reveal(),
    tenantId: app.tenantId,
    token: token.reveal(),
  });
}

export async function removeMailbox(
  context: MailboxesContext,
  actor: Actor,
  mailboxId: Id<"mbx">,
): Promise<Removed> {
  const { db } = context.runtime;
  const { workspaceId, userId } = actor;
  const mailbox = await findMailbox(db, workspaceId, mailboxId);
  if (mailbox === null) throw new AppError(CORE_ERRORS.notFound, { details: { mailboxId } });
  const ref = { resourceType: MAILBOX_RESOURCE, resourceId: mailboxId };
  const owner = await findResource(db, workspaceId, ref);
  if (owner?.ownerId !== userId) throw new AppError(MAILBOX_ERRORS.notOwner);
  return await retireMailbox(context, actor, mailbox);
}

/**
 * Everything removing does, without the owner check: for the owner's removal
 * above, and for a workspace's archive (`retireWorkspaceMailboxes`).
 */
export async function retireMailbox(
  context: MailboxesContext,
  actor: Actor,
  mailbox: MailboxRow,
): Promise<Removed> {
  const { runtime, logger } = context;
  const { db } = runtime;
  const { workspaceId, userId, correlationId } = actor;
  const mailboxId = mailbox.id as Id<"mbx">;
  const ref = { resourceType: MAILBOX_RESOURCE, resourceId: mailboxId };
  const credential = await findCredential(db, workspaceId, mailboxId);

  await coordinatorFor(context.coordinators, mailboxId).stop({ correlationId, causationId: null });
  const revokedAtProvider = await revokeAtProvider(context, mailbox, workspaceId);
  const vault = context.vault.forWorkspace(workspaceId);
  await wipeSecrets(vault, mailboxId, { actor: userId, correlationId });

  const repository = db.forWorkspace(workspaceId);
  const uow = repository.unitOfWork();
  uow.add(repository.update(mailboxes, { removedAt: runtime.now() }, eq(mailboxes.id, mailboxId)));
  uow.add(repository.delete(mailboxCredentials, eq(mailboxCredentials.mailboxId, mailboxId)));
  uow.add(
    repository.delete(
      resourceScopes,
      and(
        eq(resourceScopes.resourceType, ref.resourceType),
        eq(resourceScopes.resourceId, mailboxId),
      ),
    ),
  );
  if (mailbox.providerAppScope === "instance")
    uow.add(db.forInstance().delete(mailboxAppLinks, eq(mailboxAppLinks.mailboxId, mailboxId)));
  const kind = credential?.kind ?? (mailbox.provider === "smtp" ? "password" : "oauth");
  uow.add(
    auditEntry(repository, actor, "mailbox.removed", mailboxId, null, {
      provider: mailbox.provider,
      providerAppId: mailbox.providerAppId,
      credential: kind,
    }),
  );
  const event = mailboxEvent(runtime, actor, mailboxId, "credential.removed", {
    mailboxId,
    providerAppId: mailbox.providerAppId,
    kind,
    revokedAtProvider,
  });
  await commitAndDispatch(runtime, uow, [event], logger);
  // Hosted mode: the mailbox no longer counts against the plan (AC-F050-2).
  await workerBilling()
    .release(workspaceId, PLAN_LIMITS.mailboxes, mailboxId)
    .catch((error: unknown) => {
      logger.warn("mailbox claim left on the plan", { code: toAppError(error).code });
    });
  return { mailboxId, revokedAtProvider };
}
