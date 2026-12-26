/** Which of many addresses the account-wide suppression list holds, read a slice at a time. */
import { IMPORT_ROWS_MAX } from "@ce/core/constants";
import { and, eq, inJsonList, suppressions, type Database, type Row } from "@ce/db";
import { partsOf } from "../import/chunks.ts";
import { addressHashOf } from "./address.ts";

/** Those of `emails` that are suppressed, in any workspace: for `reason` alone when one is given. */
export async function suppressedAmong(
  db: Database,
  emails: readonly string[],
  reason?: Row<typeof suppressions>["reason"],
): Promise<ReadonlySet<string>> {
  const byHash = new Map<string, string>();
  for (const email of emails) byHash.set(await addressHashOf(email), email);
  const found = new Set<string>();
  for (const slice of partsOf([...byHash.keys()], IMPORT_ROWS_MAX)) {
    const rows = await db.forInstance().select(suppressions, {
      where: and(
        inJsonList(suppressions.addressHash, slice),
        reason === undefined ? undefined : eq(suppressions.reason, reason),
      ),
      limit: slice.length,
    });
    for (const row of rows) {
      const email = byHash.get(row.addressHash);
      if (email !== undefined) found.add(email);
    }
  }
  return found;
}
