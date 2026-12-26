/**
 * Opens the adapter a mailbox sends through (docs/ARCHITECTURE.md,
 * Adapters): the registry's mailbox adapter for the mailbox's provider,
 * given its credentials. OAuth mailboxes get their access token from the
 * mailbox's coordinator, which refreshes it (and is told when the provider
 * refused it); SMTP and IMAP mailboxes get their servers from the stored
 * credential row and the password from the workspace vault.
 */
import { adapterRegistry, type MailboxAdapter, type MailCredentials } from "@ce/adapters";
import { SMTP_STARTTLS_PORT } from "@ce/core/constants";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { eq, mailboxCredentials, type Database } from "@ce/db";
import type { MailboxCoordinator } from "../../objects/mailbox-coordinator/index.ts";
import { coordinatorFor } from "../../objects/mailbox-coordinator/index.ts";
import type { Vault } from "../../platform/vault/index.ts";
import { passwordNameOf } from "../mailboxes/index.ts";
import { SEND_ERRORS } from "./errors.ts";
import type { MailNetwork } from "./network.ts";

/** Adapter settings for sending; Gmail's one setting (its push topic) is for reading only. */
const SEND_CONFIG: Readonly<Record<string, unknown>> = Object.freeze({
  gmail: { pushTopic: null },
});

export interface MailboxIdentity {
  readonly id: Id<"mbx">;
  readonly workspaceId: Id<"ws">;
  readonly address: string;
  readonly provider: string;
}

export interface AdapterContext {
  readonly db: Database;
  readonly vault: Vault;
  readonly coordinators: DurableObjectNamespace<MailboxCoordinator>;
  readonly network: MailNetwork;
  readonly now: () => number;
  readonly correlationId: string;
}

export interface OpenedMailbox {
  readonly adapter: MailboxAdapter;
  /** OAuth: the next access token is asked for as a refresh, after the provider refused one. */
  readonly tokenRefused: (() => void) | null;
}

/** The installed mailbox adapter for the provider; refuses with `send.no_adapter` when none is. */
export function adapterIdFor(provider: string): string {
  const manifest = adapterRegistry.list("mailbox").find((entry) => entry.provider === provider);
  if (manifest === undefined) throw new AppError(SEND_ERRORS.noAdapter, { details: { provider } });
  return manifest.id;
}

function isNotFound(error: unknown): boolean {
  return error instanceof AppError && error.code === CORE_ERRORS.notFound.code;
}

async function passwordCredentials(
  context: AdapterContext,
  mailbox: MailboxIdentity,
): Promise<MailCredentials> {
  const [row] = await context.db.forWorkspace(mailbox.workspaceId).select(mailboxCredentials, {
    where: eq(mailboxCredentials.mailboxId, mailbox.id),
    limit: 1,
  });
  const { username, smtpHost, smtpPort, imapHost, imapPort } = row ?? {};
  if (!username || !smtpHost || !smtpPort || !imapHost || !imapPort)
    throw new AppError(SEND_ERRORS.credentialsMissing, { details: { mailboxId: mailbox.id } });
  let password: string;
  try {
    password = (
      await context.vault.forWorkspace(mailbox.workspaceId).get(passwordNameOf(mailbox.id))
    ).reveal();
  } catch (error) {
    if (!isNotFound(error)) throw error;
    throw new AppError(SEND_ERRORS.credentialsMissing, { details: { mailboxId: mailbox.id } });
  }
  const security = (port: number): "starttls" | "tls" =>
    port === SMTP_STARTTLS_PORT ? "starttls" : "tls";
  return {
    kind: "password",
    username,
    password,
    smtp: { host: smtpHost, port: smtpPort, security: security(smtpPort) },
    imap: { host: imapHost, port: imapPort, security: security(imapPort) },
  };
}

function oauthCredentials(context: AdapterContext, mailbox: MailboxIdentity) {
  const stub = coordinatorFor(context.coordinators, mailbox.id);
  let rejected = false;
  const credentials: MailCredentials = {
    kind: "oauth",
    async accessToken() {
      const answer = await stub
        .accessToken({ rejected, correlationId: context.correlationId })
        .catch((error: unknown) => {
          // The coordinator restarted: nothing was handed over, so it may be tried again (CR-220).
          throw new AppError(SEND_ERRORS.credentialsUnavailable, {
            details: { reason: "coordinator" },
            cause: error,
          });
        });
      rejected = false;
      if (!answer.ok)
        throw new AppError(SEND_ERRORS.credentialsUnavailable, {
          details: { reason: answer.reason },
        });
      return answer.accessToken;
    },
  };
  return { credentials, tokenRefused: () => (rejected = true) };
}

/** The mailbox's adapter, ready to send. */
export async function openMailbox(
  context: AdapterContext,
  mailbox: MailboxIdentity,
): Promise<OpenedMailbox> {
  const adapterId = adapterIdFor(mailbox.provider);
  const oauth = mailbox.provider === "smtp" ? null : oauthCredentials(context, mailbox);
  const credentials = oauth?.credentials ?? (await passwordCredentials(context, mailbox));
  const adapter = adapterRegistry.create("mailbox", adapterId, {
    mailbox: { id: mailbox.id, address: mailbox.address },
    config: SEND_CONFIG[adapterId] ?? {},
    credentials,
    fetch: context.network.fetch,
    connect: context.network.connect,
    now: context.now,
  });
  return { adapter, tokenRefused: oauth?.tokenRefused ?? null };
}
