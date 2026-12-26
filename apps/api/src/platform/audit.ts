/** Writes one change a member (or the system) made to the audit log (CR-228). */
import { auditLog, type ScopedRepository } from "@ce/db";
import type { Id } from "@ce/core/ids";

export function recordChange(
  repository: ScopedRepository,
  by: { readonly actor: string; readonly correlationId: Id<"cor"> },
  action: string,
  subject: string,
  before: object | null,
  after: object | null,
) {
  const { actor, correlationId } = by;
  return repository.insert(auditLog, { actor, action, subject, before, after, correlationId });
}
