/**
 * The suppression check (AC-F023-3): the send interface (T-030) and the
 * sequence engine (T-039) ask it before every send, and imports (T-047)
 * before adding a person. The list is account-wide: an address suppressed
 * from any workspace is refused in every workspace.
 */
import { AppError } from "@ce/core/errors";
import { eq, suppressions, type Database, type Row } from "@ce/db";
import { addressHashOf, type AddressHash } from "./address.ts";
import { SUPPRESSION_ERRORS } from "./errors.ts";

export type SuppressionRow = Row<typeof suppressions>;

/** The suppression of an address hash, or null when it may be emailed. */
export async function suppressionOf(
  db: Database,
  addressHash: AddressHash,
): Promise<SuppressionRow | null> {
  const [row] = await db.forInstance().select(suppressions, {
    where: eq(suppressions.addressHash, addressHash),
    limit: 1,
  });
  return row ?? null;
}

/** Whether `address` is on the suppression list, in any workspace. */
export async function isSuppressed(db: Database, address: string): Promise<boolean> {
  return (await suppressionOf(db, await addressHashOf(address))) !== null;
}

/**
 * Refuses with `suppression.suppressed` when `address` may not be emailed.
 * The reason is told only to the workspace the suppression came from;
 * another workspace learns only that it came from elsewhere (CR-123, SEC-5).
 */
export async function assertNotSuppressed(
  db: Database,
  address: string,
  workspaceId: string,
): Promise<void> {
  const row = await suppressionOf(db, await addressHashOf(address));
  if (row !== null)
    throw new AppError(SUPPRESSION_ERRORS.suppressed, {
      details: { reason: row.sourceWorkspaceId === workspaceId ? row.reason : "other_workspace" },
    });
}
