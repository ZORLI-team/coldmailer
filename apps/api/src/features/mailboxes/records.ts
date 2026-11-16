/**
 * The audit entries and events mailbox connection writes. Payloads and
 * snapshots carry ids and small facts: never a token, a password or the
 * mailbox's address (CL-EVENT-02, CL-SEC-02).
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import { auditLog, type ScopedRepository } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import type { Connection } from "./connect.ts";
import type { Actor } from "./model.ts";

export function mailboxEvent(
  runtime: Pick<EventRuntime, "newId" | "now">,
  actor: Actor,
  mailboxId: Id<"mbx">,
  type: "mailbox.connected" | "credential.connected" | "credential.removed",
  payload: Record<string, unknown>,
): EventInput {
  return createEvent(
    getEvent(type, 1),
    {
      workspaceId: actor.workspaceId,
      subject: `mailbox:${mailboxId}`,
      actor: actor.userId,
      correlationId: actor.correlationId,
      payload,
    },
    { newId: runtime.newId, now: runtime.now },
  );
}

/** What the audit log keeps of a connection: how it signs in, never its secrets. */
export function snapshotOf(connection: Connection) {
  const { credential } = connection;
  return {
    provider: connection.provider,
    providerAppId: connection.app?.id ?? null,
    visibility: connection.visibility,
    credential: credential.kind,
    ...(credential.kind === "oauth"
      ? { scopes: [...credential.scopes] }
      : {
          smtp: `${credential.smtpHost}:${String(credential.smtpPort)}`,
          imap: `${credential.imapHost}:${String(credential.imapPort)}`,
        }),
  };
}

export function auditEntry(
  repository: ScopedRepository,
  actor: Actor,
  action: string,
  mailboxId: Id<"mbx">,
  after: object | null,
  before: object | null = null,
) {
  return repository.insert(auditLog, {
    actor: actor.userId,
    action,
    subject: `mailbox:${mailboxId}`,
    before,
    after,
    correlationId: actor.correlationId,
  });
}
