/**
 * Do-not-contact domains from a CRM (AC-F048-4, AC-F042-3): the domains the
 * CRM holds as opportunities or customers, at most IMPORT_ROWS_MAX, added
 * to the workspace's do-not-contact list with source `crm`, as a CSV import
 * would add them (domains already listed are counted, not stored twice).
 */
import { IMPORT_ROWS_MAX } from "@ce/core/constants";
import type { ScopedRepository } from "@ce/db";
import { importDoNotContact } from "../campaigns/index.ts";
import { readyCrmAdapter, type CrmAccount } from "./providers.ts";
import type { CrmProvider } from "./section.ts";

type DncImportResult = Awaited<ReturnType<typeof importDoNotContact>>;

/** The header that makes the import read the one column as domains. */
const HEADER = "domain";

export async function importCrmDoNotContact(
  account: CrmAccount,
  workspace: ScopedRepository,
  input: { provider: CrmProvider; userId: string },
): Promise<DncImportResult> {
  const adapter = await readyCrmAdapter(account, input.provider);
  const domains = await adapter.doNotContactDomains(IMPORT_ROWS_MAX);
  if (domains.length === 0) return { added: 0, alreadyListed: 0, invalid: 0 };
  return await importDoNotContact(workspace, {
    csv: [HEADER, ...domains].join("\n"),
    source: "crm",
    userId: input.userId,
  });
}
