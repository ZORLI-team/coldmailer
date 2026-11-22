/**
 * Opens the adapter a mailbox is read through (docs/ARCHITECTURE.md,
 * Adapters), inside its coordinator: the registry's mailbox adapter for the
 * provider, with Gmail's push topic from the issuing provider app (so the
 * watch can start), the access token from the coordinator (asked again as a
 * refresh after the provider refused one), or the SMTP and IMAP servers
 * from the stored credential row and the password from the workspace vault.
 */
import {
  adapterRegistry,
  type MailboxAdapter,
  type MailCredentials,
  type TcpConnect,
} from "@ce/adapters";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { eq, mailboxCredentials, providerApps, type Database } from "@ce/db";
import type { CatchUpAccessToken } from "../../objects/mailbox-coordinator/pacing/catch-up.ts";
import type { Vault } from "../../platform/vault/index.ts";
import { passwordNameOf } from "../mailboxes/index.ts";
import { INBOUND_ERRORS } from "./errors.ts";

/** RFC 6409 submission: the port that upgrades with STARTTLS; 465 and 993 are TLS from the start. */
const STARTTLS_PORT = 587;

export interface ReadNetwork {
  readonly fetch: typeof fetch;
  readonly connect: TcpConnect;
}

export interface ReadMailbox {
  readonly id: Id<"mbx">;
  readonly workspaceId: Id<"ws">;
  readonly address: string;
  readonly provider: string;
  readonly providerAppId: string | null;
  readonly providerAppScope: "workspace" | "instance" | null;
}

export interface ReaderContext {
  readonly db: Database;
  readonly vault: Vault;
  readonly network: ReadNetwork;
  readonly accessToken: CatchUpAccessToken;
  readonly now: () => number;
}

export interface OpenedReader {
  readonly adapter: MailboxAdapter;
  /** Gmail's Pub/Sub topic when the provider app pushes; null when the mailbox is polled. */
  readonly pushTopic: string | null;
  /** OAuth: the next access token is asked for as a refresh, after the provider refused one. */
  readonly tokenRefused: (() => void) | null;
}

function adapterIdFor(provider: string): string {
  const manifest = adapterRegistry.list("mailbox").find((entry) => entry.provider === provider);
  if (manifest === undefined)
    throw new AppError(INBOUND_ERRORS.noAdapter, { details: { provider } });
  return manifest.id;
}

/** The issuing app's Pub/Sub topic (Google), or null. */
async function pushTopicOf(db: Database, mailbox: ReadMailbox): Promise<string | null> {
  if (mailbox.provider !== "google" || mailbox.providerAppId === null) return null;
  const scope =
    mailbox.providerAppScope === "instance"
      ? db.forInstance()
      : db.forWorkspace(mailbox.workspaceId);
  const [app] = await scope.select(providerApps, {
    where: eq(providerApps.id, mailbox.providerAppId),
    limit: 1,
  });
  return app?.pubsubTopic ?? null;
}

async function passwordCredentials(
  context: ReaderContext,
  mailbox: ReadMailbox,
): Promise<MailCredentials> {
  const [row] = await context.db.forWorkspace(mailbox.workspaceId).select(mailboxCredentials, {
    where: eq(mailboxCredentials.mailboxId, mailbox.id),
    limit: 1,
  });
  const { username, smtpHost, smtpPort, imapHost, imapPort } = row ?? {};
  if (!username || !smtpHost || !smtpPort || !imapHost || !imapPort)
    throw new AppError(INBOUND_ERRORS.credentialsMissing, { details: { mailboxId: mailbox.id } });
  let password: string;
  try {
    const vault = context.vault.forWorkspace(mailbox.workspaceId);
    password = (await vault.get(passwordNameOf(mailbox.id))).reveal();
  } catch (error) {
    if (!(error instanceof AppError && error.code === CORE_ERRORS.notFound.code)) throw error;
    throw new AppError(INBOUND_ERRORS.credentialsMissing, { details: { mailboxId: mailbox.id } });
  }
  const security = (port: number): "starttls" | "tls" =>
    port === STARTTLS_PORT ? "starttls" : "tls";
  return {
    kind: "password",
    username,
    password,
    smtp: { host: smtpHost, port: smtpPort, security: security(smtpPort) },
    imap: { host: imapHost, port: imapPort, security: security(imapPort) },
  };
}

function oauthCredentials(context: ReaderContext) {
  let rejected = false;
  const credentials: MailCredentials = {
    kind: "oauth",
    async accessToken() {
      const answer = await context.accessToken({ rejected });
      rejected = false;
      if (!answer.ok)
        throw new AppError(INBOUND_ERRORS.credentialsUnavailable, {
          details: { reason: answer.reason },
        });
      return answer.accessToken;
    },
  };
  return { credentials, tokenRefused: () => (rejected = true) };
}

/** The mailbox's adapter, ready to read. */
export async function openReader(
  context: ReaderContext,
  mailbox: ReadMailbox,
): Promise<OpenedReader> {
  const adapterId = adapterIdFor(mailbox.provider);
  const pushTopic = await pushTopicOf(context.db, mailbox);
  const oauth = mailbox.provider === "smtp" ? null : oauthCredentials(context);
  const credentials = oauth?.credentials ?? (await passwordCredentials(context, mailbox));
  const adapter = adapterRegistry.create("mailbox", adapterId, {
    mailbox: { id: mailbox.id, address: mailbox.address },
    config: adapterId === "gmail" ? { pushTopic } : {},
    credentials,
    fetch: context.network.fetch,
    connect: context.network.connect,
    now: context.now,
  });
  return { adapter, pushTopic, tokenRefused: oauth?.tokenRefused ?? null };
}
