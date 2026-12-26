/**
 * Connecting a mailbox (F-018), the part OAuth and SMTP and IMAP share. The
 * mailbox's secrets go to the vault first; then its row, its credential row,
 * its ownership row (`claimResource`, personal or shared, CR-028), an audit
 * entry, `mailbox.connected` and `credential.connected` commit in one batch.
 * If that batch fails the secrets are wiped again. One address is connected
 * in one workspace only (AC-F018-2): the unique index refuses the second.
 *
 * The same address in the same workspace is a reconnect, allowed only to the
 * mailbox's owner: the secrets are replaced, never added, the mailbox is
 * `active` again if it awaited reconnection (CR-028), and
 * `credential.connected` says `reconnect`. An OAuth mailbox is then tracked
 * by its coordinator (T-022), which refreshes its tokens.
 *
 * In hosted mode a new mailbox is also held against the workspace's plan
 * limit `mailboxes` in BuildBase before it is saved (F-050, AC-F050-2;
 * 402 `billing.limit_reached` at the limit), and given back if the save fails.
 */
import { MAILBOXES_MAX } from "@ce/core/constants";
import { AppError, CORE_ERRORS, isConflict, toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import {
  and,
  eq,
  mailboxAppLinks,
  mailboxCredentials,
  mailboxes,
  resourceScopes,
  type ScopedRepository,
} from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import { PLAN_LIMITS, workerBilling } from "../../platform/billing/index.ts";
import { claimResource, findResource } from "../../platform/ownership/index.ts";
import { isWorkspaceActive } from "../../platform/provisioning/directory.ts";
import type { MailboxesContext } from "./context.ts";
import { MAILBOX_ERRORS } from "./errors.ts";
import { credentialRow, mailboxFields } from "./connection-rows.ts";
import { auditEntry, mailboxEvent, snapshotOf } from "./records.ts";
import { MAILBOX_RESOURCE, type Actor, type MailboxProvider, type Visibility } from "./model.ts";
import { saveSecrets, wipeSecrets, type MailboxSecrets } from "./secrets.ts";
import { findByAddress, listConnected, type MailboxRow } from "./store.ts";

export interface ProviderAppRef {
  readonly id: Id<"app">;
  readonly scope: "workspace" | "instance";
}

export type CredentialFields =
  | { readonly kind: "oauth"; readonly scopes: readonly string[]; readonly expiresAt: number }
  | {
      readonly kind: "password";
      readonly username: string;
      readonly smtpHost: string;
      readonly smtpPort: number;
      readonly imapHost: string;
      readonly imapPort: number;
    };

export interface Connection {
  readonly actor: Actor;
  readonly visibility: Visibility;
  /** Lower case. */
  readonly address: string;
  readonly displayName: string | null;
  readonly provider: MailboxProvider;
  readonly app: ProviderAppRef | null;
  readonly credential: CredentialFields;
  readonly secrets: MailboxSecrets;
}

export interface Connected {
  readonly mailbox: MailboxRow;
  readonly reconnect: boolean;
}

function credentialConnected(
  context: MailboxesContext,
  connection: Connection,
  id: Id<"mbx">,
  reconnect: boolean,
) {
  return mailboxEvent(context.runtime, connection.actor, id, "credential.connected", {
    mailboxId: id,
    providerAppId: connection.app?.id ?? null,
    kind: connection.credential.kind,
    reconnect,
  });
}

async function readMailbox(repository: ScopedRepository, id: Id<"mbx">): Promise<MailboxRow> {
  const [row] = await repository.select(mailboxes, { where: eq(mailboxes.id, id), limit: 1 });
  if (row === undefined) throw new AppError(CORE_ERRORS.unexpected);
  return row;
}

function linkQuery(context: MailboxesContext, connection: Connection, id: Id<"mbx">) {
  const { app } = connection;
  if (app?.scope !== "instance") return null;
  return context.runtime.db.forInstance().insert(mailboxAppLinks, {
    providerAppId: app.id,
    mailboxId: id,
    mailboxWorkspaceId: connection.actor.workspaceId,
  });
}

/** Wipes the secrets of a mailbox that was not saved; a failure is logged by code. */
async function wipeAfterFailure(context: MailboxesContext, connection: Connection, id: Id<"mbx">) {
  const { workspaceId, userId, correlationId } = connection.actor;
  try {
    await wipeSecrets(context.vault.forWorkspace(workspaceId), id, {
      actor: userId,
      correlationId,
    });
  } catch (error) {
    context.logger.warn("mailbox secrets left in the vault", {
      code: toAppError(error).code,
      mailboxId: id,
    });
  }
}

async function addNew(context: MailboxesContext, connection: Connection): Promise<MailboxRow> {
  const { runtime, logger } = context;
  const { db } = runtime;
  const { workspaceId, userId, correlationId } = connection.actor;
  if ((await listConnected(db, workspaceId)).length >= MAILBOXES_MAX)
    throw new AppError(MAILBOX_ERRORS.limitReached, { details: { max: MAILBOXES_MAX } });
  const id: Id<"mbx"> = runtime.newId("mbx");
  const billing = workerBilling();
  await billing.claim(workspaceId, PLAN_LIMITS.mailboxes, id);
  const vault = context.vault.forWorkspace(workspaceId);
  const repository = db.forWorkspace(workspaceId);
  const uow = repository.unitOfWork();
  uow.add(
    repository.insert(mailboxes, {
      id,
      address: connection.address,
      displayName: connection.displayName,
      ...mailboxFields(connection, runtime.now()),
    }),
  );
  uow.add(repository.insert(mailboxCredentials, credentialRow(connection, id)));
  uow.add(
    claimResource(db, workspaceId, {
      resourceType: MAILBOX_RESOURCE,
      resourceId: id,
      ownerId: userId,
      scope: connection.visibility,
    }),
  );
  const link = linkQuery(context, connection, id);
  if (link !== null) uow.add(link);
  uow.add(
    auditEntry(repository, connection.actor, "mailbox.connected", id, snapshotOf(connection)),
  );
  const events = [
    mailboxEvent(runtime, connection.actor, id, "mailbox.connected", {
      mailboxId: id,
      provider: connection.provider,
      providerAppId: connection.app?.id ?? null,
      visibility: connection.visibility,
    }),
    credentialConnected(context, connection, id, false),
  ];
  try {
    await saveSecrets(vault, id, connection.secrets, { actor: userId, correlationId });
    await commitAndDispatch(runtime, uow, events, logger);
  } catch (error) {
    await wipeAfterFailure(context, connection, id);
    await billing.release(workspaceId, PLAN_LIMITS.mailboxes, id).catch((cleanup: unknown) => {
      logger.warn("mailbox claim left on the plan", { code: toAppError(cleanup).code });
    });
    if (isConflict(error)) throw new AppError(MAILBOX_ERRORS.addressTaken, { cause: error });
    throw error;
  }
  return readMailbox(repository, id);
}

async function reconnect(
  context: MailboxesContext,
  connection: Connection,
  existing: MailboxRow,
): Promise<MailboxRow> {
  const { runtime, logger } = context;
  const { db } = runtime;
  const { workspaceId, userId, correlationId } = connection.actor;
  const id = existing.id as Id<"mbx">;
  const owner = await findResource(db, workspaceId, {
    resourceType: MAILBOX_RESOURCE,
    resourceId: id,
  });
  if (owner?.ownerId !== userId) throw new AppError(MAILBOX_ERRORS.connectedByAnother);
  const vault = context.vault.forWorkspace(workspaceId);
  await saveSecrets(vault, id, connection.secrets, { actor: userId, correlationId });
  const repository = db.forWorkspace(workspaceId);
  const uow = repository.unitOfWork();
  uow.add(
    repository.update(
      mailboxes,
      {
        ...mailboxFields(connection, runtime.now()),
        // A reconnect keeps its place among the domain's mailboxes (CR-139): the
        // first MAX_MAILBOXES_PER_DOMAIN connected are the ones that send cold.
        connectedAt: existing.connectedAt,
        // No coordinator watches a password's health: the reading does, and it signs in again now.
        ...(connection.credential.kind === "password" ? { health: null } : {}),
        displayName: connection.displayName ?? existing.displayName,
      },
      eq(mailboxes.id, id),
    ),
  );
  uow.add(repository.delete(mailboxCredentials, eq(mailboxCredentials.mailboxId, id)));
  uow.add(repository.insert(mailboxCredentials, credentialRow(connection, id)));
  uow.add(
    repository.update(
      resourceScopes,
      { state: "active" },
      and(
        eq(resourceScopes.resourceType, MAILBOX_RESOURCE),
        eq(resourceScopes.resourceId, id),
        eq(resourceScopes.state, "awaiting_reconnection"),
      ),
    ),
  );
  if (existing.providerAppScope === "instance" && existing.providerAppId !== null)
    uow.add(
      db
        .forInstance()
        .delete(
          mailboxAppLinks,
          and(
            eq(mailboxAppLinks.providerAppId, existing.providerAppId),
            eq(mailboxAppLinks.mailboxId, id),
          ),
        ),
    );
  const link = linkQuery(context, connection, id);
  if (link !== null) uow.add(link);
  uow.add(
    auditEntry(repository, connection.actor, "mailbox.reconnected", id, snapshotOf(connection)),
  );
  await commitAndDispatch(
    runtime,
    uow,
    [credentialConnected(context, connection, id, true)],
    logger,
  );
  return readMailbox(repository, id);
}

/** The coordinator refreshes an OAuth mailbox's tokens; an SMTP mailbox has none to refresh. */
async function coordinate(context: MailboxesContext, connection: Connection, mailboxId: Id<"mbx">) {
  const { credential, app, actor, provider } = connection;
  const stub = coordinatorFor(context.coordinators, mailboxId);
  if (credential.kind === "password" || app === null || provider !== "google") {
    await stub.untrack();
    return;
  }
  await stub.track({
    mailboxId,
    workspaceId: actor.workspaceId,
    provider,
    providerAppId: app.id,
    providerAppScope: app.scope,
    scopes: [...credential.scopes],
    expiresAt: credential.expiresAt,
    correlationId: actor.correlationId,
  });
}

export async function connectMailbox(
  context: MailboxesContext,
  connection: Connection,
): Promise<Connected> {
  const { db } = context.runtime;
  if (!(await isWorkspaceActive(db, connection.actor.workspaceId)))
    throw new AppError(MAILBOX_ERRORS.workspaceInactive);
  const existing = await findByAddress(db, connection.actor.workspaceId, connection.address);
  const mailbox =
    existing === null
      ? await addNew(context, connection)
      : await reconnect(context, connection, existing);
  if (existing !== null || connection.credential.kind === "oauth")
    await coordinate(context, connection, mailbox.id as Id<"mbx">);
  return { mailbox, reconnect: existing !== null };
}
