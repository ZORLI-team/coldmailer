/**
 * The workspace's connected mailboxes by domain: which mailboxes a domain's
 * failure pauses (AC-F022-2), which DKIM selectors to look for, how many
 * mailboxes share a domain (MAX_MAILBOXES_PER_DOMAIN), and the domains of
 * mailboxes not added as sending domains yet.
 */
import { MAILBOXES_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { asc, isNull, mailboxes, type Database, type MailboxProvider } from "@ce/db";
import { domainOfAddress } from "./model.ts";

export interface DomainMailbox {
  id: Id<"mbx">;
  address: string;
  provider: MailboxProvider;
  connectedAt: number;
}

/** Connected mailboxes, grouped by domain, each group oldest first. */
export async function mailboxesByDomain(
  db: Database,
  workspaceId: Id<"ws">,
): Promise<Map<string, DomainMailbox[]>> {
  const rows = await db.forWorkspace(workspaceId).select(mailboxes, {
    where: isNull(mailboxes.removedAt),
    orderBy: [asc(mailboxes.connectedAt), asc(mailboxes.id)],
    limit: MAILBOXES_MAX,
  });
  const byDomain = new Map<string, DomainMailbox[]>();
  for (const row of rows) {
    const domain = domainOfAddress(row.address);
    const mailbox = {
      id: row.id as Id<"mbx">,
      address: row.address,
      provider: row.provider,
      connectedAt: row.connectedAt,
    };
    byDomain.set(domain, [...(byDomain.get(domain) ?? []), mailbox]);
  }
  return byDomain;
}

export async function mailboxesOn(
  db: Database,
  workspaceId: Id<"ws">,
  domain: string,
): Promise<DomainMailbox[]> {
  return (await mailboxesByDomain(db, workspaceId)).get(domain) ?? [];
}

/** The selectors each provider signs with by default; others use a usual name. */
const PROVIDER_SELECTORS: Readonly<Record<MailboxProvider, readonly string[]>> = {
  google: ["google"],
  microsoft: ["selector1", "selector2"],
  smtp: ["default", "dkim", "mail", "s1", "s2", "k1"],
};

/**
 * The DKIM selectors to look for: the one the admin named, else those of the
 * domain's mailboxes' providers, else every usual one.
 */
export function selectorsFor(
  named: string | null,
  mailboxesOnDomain: readonly Pick<DomainMailbox, "provider">[],
): string[] {
  if (named !== null) return [named];
  const providers =
    mailboxesOnDomain.length === 0
      ? (Object.keys(PROVIDER_SELECTORS) as MailboxProvider[])
      : mailboxesOnDomain.map((mailbox) => mailbox.provider);
  return [...new Set(providers.flatMap((provider) => PROVIDER_SELECTORS[provider]))];
}
