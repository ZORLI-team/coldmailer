/**
 * Do-not-contact domains from a CRM (AC-F048-4, AC-F042-3): the domains the
 * CRM holds as opportunities or customers, at most IMPORT_ROWS_MAX, added
 * to the workspace's do-not-contact list with source `crm`, as a CSV import
 * would add them (domains already listed are counted, not stored twice).
 * A CRM holding more answers `truncated`, so the cut is never silent (CR-139).
 */
import { IMPORT_ROWS_MAX } from "@ce/core/constants";
import type { ScopedRepository } from "@ce/db";
import { importDoNotContact } from "../campaigns/index.ts";
import { readyCrmAdapter, type CrmAccount } from "./providers.ts";
import type { CrmProvider } from "./section.ts";

type DncImportResult = Awaited<ReturnType<typeof importDoNotContact>> & {
  /** The CRM held more than IMPORT_ROWS_MAX domains; only the first were imported. */
  readonly truncated: boolean;
};

/** The header that makes the import read the one column as domains. */
const HEADER = "domain";

export async function importCrmDoNotContact(
  account: CrmAccount,
  workspace: ScopedRepository,
  input: { provider: CrmProvider; userId: string },
): Promise<DncImportResult> {
  const adapter = await readyCrmAdapter(account, input.provider);
  const found = await adapter.doNotContactDomains(IMPORT_ROWS_MAX + 1);
  const truncated = found.length > IMPORT_ROWS_MAX;
  const domains = found.slice(0, IMPORT_ROWS_MAX);
  if (domains.length === 0) return { added: 0, alreadyListed: 0, invalid: 0, truncated };
  const result = await importDoNotContact(workspace, {
    csv: [HEADER, ...domains].join("\n"),
    source: "crm",
    userId: input.userId,
  });
  return { ...result, truncated };
}
