/**
 * Keeping commitments found in one message we sent as suggestions for a
 * person (CR-131): the promises an agent named (CR-186), and those a
 * re-read of old mail finds. Suggestions are written to
 * `account_commitment_suggestions` with the message's mailbox, so only its
 * readers see them; their dedupe key makes a retried event write nothing
 * twice.
 */
import { newId } from "@ce/core/ids";
import {
  accountCommitmentSuggestions,
  accountCommitments,
  contacts,
  eq,
  mailboxes,
  messages,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { draftMailboxes } from "./source.ts";
import { fromMailboxes } from "./store.ts";
import type { Known, Suggestion } from "./suggest.ts";

type MessageRow = Row<typeof messages>;

async function one<T>(rows: PromiseLike<T[]>): Promise<T | null> {
  const [row] = await rows;
  return row ?? null;
}

/** The person we wrote to: the first recipient that is not our own mailbox. */
async function recipientOf(repository: ScopedRepository, message: MessageRow) {
  const box = await one(
    repository.select(mailboxes, { where: eq(mailboxes.id, message.mailboxId), limit: 1 }),
  );
  const ours = new Set([box?.address.toLowerCase() ?? "", message.fromAddress.toLowerCase()]);
  return (
    [...message.addresses.to, ...message.addresses.cc]
      .map((address) => address.toLowerCase())
      .find((address) => !ours.has(address)) ?? null
  );
}

/**
 * What the company's account knows that this mailbox may read: its
 * commitments and earlier suggestions from this mailbox, a shared one or
 * no mailbox. A teammate's private mailbox stays out of what an agent is told (CR-139).
 */
export async function knownOf(
  repository: ScopedRepository,
  companyId: string,
  mailboxId: string,
): Promise<Known[]> {
  const readable = fromMailboxes(await draftMailboxes(repository, mailboxId));
  const [recorded, suggested] = await Promise.all([
    repository.select(accountCommitments, { where: eq(accountCommitments.companyId, companyId) }),
    repository.select(accountCommitmentSuggestions, {
      where: eq(accountCommitmentSuggestions.companyId, companyId),
    }),
  ]);
  return [...recorded, ...suggested]
    .filter((row) => readable(row.mailboxId))
    .map((row) => ({ text: row.text, value: row.value ?? null }));
}

/** The rows that keep `suggestions` from `message`, to the person written to. */
export async function suggestionWrites(
  repository: ScopedRepository,
  input: {
    readonly message: MessageRow;
    readonly companyId: string;
    readonly suggestions: readonly Suggestion[];
    readonly origin: "reread" | "agent";
  },
): Promise<ScopedQuery<unknown>[]> {
  const { message, companyId, suggestions, origin } = input;
  if (suggestions.length === 0) return [];
  const to = await recipientOf(repository, message);
  const contact =
    to === null
      ? null
      : await one(repository.select(contacts, { where: eq(contacts.email, to), limit: 1 }));
  return suggestions.map((suggestion) =>
    repository.insert(
      accountCommitmentSuggestions,
      {
        id: newId("cms"),
        companyId,
        kind: suggestion.kind,
        text: suggestion.text,
        value: suggestion.value,
        contactId: contact?.companyId === companyId ? contact.id : null,
        toAddress: to,
        saidAt: message.sentAt ?? message.createdAt,
        threadId: message.threadId,
        messageId: message.id,
        mailboxId: message.mailboxId,
        origin,
        promptVersion: null,
        status: "suggested",
        decidedBy: null,
        decidedAt: null,
        commitmentId: null,
        dedupeKey: `${message.id}:${suggestion.key}`,
      },
      { ignoreConflicts: true },
    ),
  );
}
