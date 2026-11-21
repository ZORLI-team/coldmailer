/** The rows a connection writes: the mailbox's fields and its credential row. */
import type { Id } from "@ce/core/ids";
import type { Connection } from "./connect.ts";

export function credentialRow(connection: Connection, mailboxId: Id<"mbx">) {
  const { credential, app } = connection;
  const empty = { username: null, smtpHost: null, smtpPort: null, imapHost: null, imapPort: null };
  return credential.kind === "oauth"
    ? {
        mailboxId,
        kind: credential.kind,
        providerAppId: app?.id ?? null,
        scopes: [...credential.scopes],
        ...empty,
      }
    : {
        mailboxId,
        kind: credential.kind,
        providerAppId: null,
        scopes: null,
        username: credential.username,
        smtpHost: credential.smtpHost,
        smtpPort: credential.smtpPort,
        imapHost: credential.imapHost,
        imapPort: credential.imapPort,
      };
}

export function mailboxFields(connection: Connection, now: number) {
  return {
    provider: connection.provider,
    providerAppId: connection.app?.id ?? null,
    providerAppScope: connection.app?.scope ?? null,
    connectedBy: connection.actor.userId,
    connectedAt: now,
  };
}
