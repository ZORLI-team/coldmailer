/** Which of these domains the workspace has as a company already, archived ones too (CR-195). */
import { companies, inJsonList, type ScopedRepository } from "@ce/db";

export async function knownDomains(
  workspace: ScopedRepository,
  domains: readonly string[],
): Promise<ReadonlySet<string>> {
  if (domains.length === 0) return new Set();
  const rows = await workspace.select(companies, {
    where: inJsonList(companies.domain, domains),
    limit: domains.length,
  });
  return new Set(rows.map(({ domain }) => domain));
}
