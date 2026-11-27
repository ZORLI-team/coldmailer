/**
 * A seeded person's account memory rows (CR-124): a price quoted to them in
 * their thread, and their introduction of themselves by the company's first
 * person (the relationship names them on one side). Fake values only.
 */
import { newId } from "@ce/core/ids";
import { accountCommitments, accountRelationships, type ScopedQuery } from "@ce/db";
import { MAILBOX, T0, type RowContext } from "./rows.ts";

export function accountRows(context: RowContext): ScopedQuery<unknown>[] {
  const { repository, company, person, contactId, thread, outbound } = context;
  const id = newId("cmt");
  return [
    repository.insert(accountCommitments, {
      id,
      companyId: company.companyId,
      kind: "price",
      text: `${person.name}, it is $49 per user per month.`,
      value: { type: "price", currency: "USD", amount: 49, period: "user/month" },
      contactId,
      toAddress: person.email,
      saidAt: T0,
      threadId: thread.threadId,
      messageId: outbound,
      mailboxId: MAILBOX.id,
      source: "extracted",
      changedBy: "system",
      dedupeKey: `${outbound}:${id}`,
    }),
    repository.insert(accountRelationships, {
      id: newId("rel"),
      companyId: company.companyId,
      kind: "reports_to",
      contactId,
      relatedContactId: newId("ct"),
      threadId: null,
      mailboxId: null,
      source: "manual",
      changedBy: "test",
    }),
  ];
}
