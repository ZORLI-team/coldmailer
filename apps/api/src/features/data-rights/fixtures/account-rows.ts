/**
 * A seeded person's account memory rows (CR-124): a price quoted to them in
 * their thread, and their introduction of themselves by the company's first
 * person (the relationship names them on one side); and two introductions
 * by name only (CR-128): one they made, one that names them; and what the
 * account history kept about them (CR-133): a commitment to them removed,
 * an introduction naming them removed, and their contact's attribute
 * changed. Fake values only.
 */
import { newId } from "@ce/core/ids";
import {
  accountCommitmentSuggestions,
  accountHistory,
  accountCommitments,
  accountIntroductions,
  accountRelationships,
  type ScopedQuery,
} from "@ce/db";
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
    repository.insert(accountCommitmentSuggestions, {
      id: newId("cms"),
      companyId: company.companyId,
      kind: "discount",
      text: `${person.name}, the usual discount applies.`,
      value: null,
      contactId,
      toAddress: person.email,
      saidAt: T0,
      threadId: thread.threadId,
      messageId: outbound,
      mailboxId: MAILBOX.id,
      origin: "model",
      promptVersion: "accounts.commitments.suggest.v1",
      status: "suggested",
      decidedBy: null,
      decidedAt: null,
      commitmentId: null,
      dedupeKey: `${outbound}:suggested`,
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
    repository.insert(accountIntroductions, {
      companyId: company.companyId,
      name: "Quinn",
      nameKey: "quinn",
      introducedBy: contactId,
      threadId: null,
      messageId: null,
      mailboxId: MAILBOX.id,
    }),
    repository.insert(accountIntroductions, {
      companyId: company.companyId,
      name: person.name,
      nameKey: person.name.toLowerCase(),
      introducedBy: newId("ct"),
      threadId: null,
      messageId: null,
      mailboxId: MAILBOX.id,
    }),
    ...historyRows(context),
  ];
}

function historyRows(context: RowContext): ScopedQuery<unknown>[] {
  const { repository, company, person, contactId, thread } = context;
  const row = {
    companyId: company.companyId,
    entityId: null,
    contactId: null,
    relatedContactId: null,
    toAddress: null,
    nameKey: null,
    threadId: null,
    mailboxId: MAILBOX.id,
    detail: null,
    beforeValue: null,
    afterValue: null,
    changedBy: "test",
    changedAt: T0,
  };
  return [
    repository.insert(accountHistory, {
      ...row,
      kind: "commitment_removed",
      subjectId: newId("cmt"),
      contactId,
      toAddress: person.email,
      threadId: thread.threadId,
      detail: { kind: "promise", text: `${person.name}, setup is on us.`, saidAt: T0 },
      dedupeKey: newId("cmt"),
    }),
    repository.insert(accountHistory, {
      ...row,
      kind: "introduction_removed",
      subjectId: `${newId("ct")}:${person.name.toLowerCase()}`,
      nameKey: person.name.toLowerCase(),
      detail: { name: person.name },
      dedupeKey: newId("cmt"),
    }),
    repository.insert(accountHistory, {
      ...row,
      kind: "attribute_changed",
      subjectId: newId("atr"),
      entityId: contactId,
      contactId,
      mailboxId: null,
      beforeValue: person.email,
      afterValue: null,
      dedupeKey: newId("cmt"),
    }),
  ];
}
