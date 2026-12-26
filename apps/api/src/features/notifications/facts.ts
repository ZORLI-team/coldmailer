/**
 * The few facts a notification names, read in the event's workspace (or the
 * instance): a thread's subject, a mailbox's address, owner and sharing, a
 * sending domain's name and a provider app's name. A row that is gone
 * answers null and the message does without it.
 */
import {
  eq,
  mailboxes,
  providerApps,
  resourceScopes,
  sendingDomains,
  threads,
  and,
  type ScopedRepository,
} from "@ce/db";

export interface MailboxFacts {
  readonly address: string | null;
  readonly provider: string | null;
  /**
   * The owner's BuildBase user id, or null when nobody owns it or its owner
   * left the workspace and it waits for a new one (CR-139): its notices then
   * go to the admins, who hand it over.
   */
  readonly ownerId: string | null;
  readonly scope: "personal" | "shared" | "instance" | null;
}

export async function threadSubject(
  repository: ScopedRepository,
  threadId: string,
): Promise<string | null> {
  const [row] = await repository.select(threads, { where: eq(threads.id, threadId), limit: 1 });
  return row?.subject ?? null;
}

export async function mailboxFacts(
  repository: ScopedRepository,
  mailboxId: string,
): Promise<MailboxFacts> {
  const [[mailbox], [scope]] = await Promise.all([
    repository.select(mailboxes, { where: eq(mailboxes.id, mailboxId), limit: 1 }),
    repository.select(resourceScopes, {
      where: and(
        eq(resourceScopes.resourceType, "mailbox"),
        eq(resourceScopes.resourceId, mailboxId),
      ),
      limit: 1,
    }),
  ]);
  return {
    address: mailbox?.address ?? null,
    provider: mailbox?.provider ?? null,
    ownerId: scope?.state === "awaiting_transfer" ? null : (scope?.ownerId ?? null),
    scope: scope?.scope ?? null,
  };
}

export async function domainName(
  repository: ScopedRepository,
  domainId: string,
): Promise<string | null> {
  const [row] = await repository.select(sendingDomains, {
    where: eq(sendingDomains.id, domainId),
    limit: 1,
  });
  return row?.domain ?? null;
}

export async function providerAppName(
  repository: ScopedRepository,
  providerAppId: string,
): Promise<string | null> {
  const [row] = await repository.select(providerApps, {
    where: eq(providerApps.id, providerAppId),
    limit: 1,
  });
  return row?.name ?? null;
}
