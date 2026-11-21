/**
 * What the provider app operations run with: the event runtime (database,
 * clock, ids, dispatch), the vault holding the client secrets, a logger, the
 * redirect URI to show, and the mailbox counters for health.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { auditLog, type ScopedRepository } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import type { AccountVault, Vault } from "../../platform/vault/index.ts";
import type { Account, ProviderAppFields } from "./model.ts";
import { timeToDay } from "./model.ts";
import type { MailboxCounters } from "./usage.ts";

export interface ProviderAppsContext {
  readonly runtime: EventRuntime;
  readonly vault: Vault;
  readonly logger: Logger;
  /** Where the provider sends people back after they sign in (AC-F017-2). */
  readonly redirectUri: string;
  readonly mailboxes: MailboxCounters;
}

/** Who makes a change, for the audit log and the events. */
export interface Change {
  readonly actor: string;
  readonly correlationId: Id<"cor">;
}

export function vaultOf(context: ProviderAppsContext, account: Account): AccountVault {
  return account === null ? context.vault.forInstance() : context.vault.forWorkspace(account);
}

/** What the audit log keeps of an app: its details and the secret's masked form, never the secret. */
export function auditSnapshot(fields: ProviderAppFields, secretMasked: string, disabled: boolean) {
  return {
    provider: fields.provider,
    name: fields.name,
    clientId: fields.clientId,
    secret: secretMasked,
    audience: fields.audience,
    publishingStatus: fields.publishingStatus,
    tenantId: fields.tenantId,
    pubsubTopic: fields.pubsubTopic,
    secretExpiresOn: fields.secretExpiresAt === null ? null : timeToDay(fields.secretExpiresAt),
    disabled,
  };
}

export function auditEntry(
  repository: ScopedRepository,
  change: Change,
  action: string,
  id: Id<"app">,
  before: object | null,
  after: object | null,
) {
  return repository.insert(auditLog, {
    actor: change.actor,
    action,
    subject: `provider_app:${id}`,
    before,
    after,
    correlationId: change.correlationId,
  });
}
