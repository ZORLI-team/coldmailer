/**
 * Attribute value changes in the account history (CR-133): each set that
 * changes a company's or contact's value, and each clear, is kept with the
 * value before and after, who and when, in the same batch as the change,
 * so the company's timeline shows earlier values, not only the latest.
 * A member's values belong to no company's timeline and are not kept here.
 */
import {
  accountHistory,
  contacts,
  eq,
  type AttributeTarget,
  type AttributeValue,
  type ScopedRepository,
} from "@ce/db";
import type { AttributeContext } from "./store.ts";

/** The company whose timeline shows a change on `entityId`; null for a member or a contact at no company. */
export async function timelineCompanyOf(
  repository: ScopedRepository,
  target: AttributeTarget,
  entityId: string,
): Promise<string | null> {
  if (target === "company") return entityId;
  if (target === "member") return null;
  const [row] = await repository.select(contacts, { where: eq(contacts.id, entityId), limit: 1 });
  return row?.companyId ?? null;
}

export interface ValueChange {
  readonly companyId: string;
  readonly target: AttributeTarget;
  readonly entityId: string;
  readonly attributeId: string;
  readonly before: AttributeValue | null;
  /** Null when it is cleared. */
  readonly after: AttributeValue | null;
  /** When the value it replaces was set, or null when there was none: a change from a value is kept once. */
  readonly replacing: number | null;
}

/** The insert keeping `change`, for the batch that makes it. */
export function changeRow(
  repository: ScopedRepository,
  context: Pick<AttributeContext, "actor" | "now">,
  change: ValueChange,
) {
  const changedAt = context.now();
  return repository.insert(
    accountHistory,
    {
      companyId: change.companyId,
      kind: "attribute_changed",
      subjectId: change.attributeId,
      entityId: change.entityId,
      contactId: change.target === "contact" ? change.entityId : null,
      relatedContactId: null,
      toAddress: null,
      nameKey: null,
      threadId: null,
      mailboxId: null,
      detail: null,
      beforeValue: change.before,
      afterValue: change.after,
      changedBy: context.actor,
      changedAt,
      dedupeKey: [
        "attribute",
        change.attributeId,
        change.entityId,
        change.replacing === null ? `new:${String(changedAt)}` : `from:${String(change.replacing)}`,
      ].join(":"),
    },
    { ignoreConflicts: true },
  );
}
