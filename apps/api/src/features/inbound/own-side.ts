/**
 * Whether an address is the workspace's own (CR-221): one of its mailboxes,
 * or on a domain it sends from or named as its main one. A coworker copied
 * into a thread takes part in it, but their other mail is not outreach, so
 * it never opens a thread. A personal mail provider's domain is nobody's own.
 */
import { SENDING_DOMAINS_MAX } from "@ce/core/constants";
import { eq, mailboxes, sendingDomains } from "@ce/db";
import { domainSettings } from "../domains/settings.ts";
import { companyDomainOf } from "../sequences/company.ts";
import type { IngestContext } from "./ingest.ts";

export async function isOwnSide(
  context: Pick<IngestContext, "runtime" | "logger" | "workspaceId" | "mailboxAddress">,
  address: string,
): Promise<boolean> {
  const { runtime, logger, workspaceId } = context;
  const workspace = runtime.db.forWorkspace(workspaceId);
  const [[mailbox], domains, mainDomain] = await Promise.all([
    workspace.select(mailboxes, { where: eq(mailboxes.address, address), limit: 1 }),
    workspace.select(sendingDomains, { limit: SENDING_DOMAINS_MAX }),
    domainSettings(runtime, logger).mainDomain(workspaceId),
  ]);
  if (mailbox !== undefined) return true;
  const domain = companyDomainOf(address);
  if (domain === null) return false;
  return (
    domain === mainDomain ||
    domain === companyDomainOf(context.mailboxAddress) ||
    domains.some((row) => row.domain === domain)
  );
}
