/**
 * Suggesting commitments from one message we sent (CR-131), after
 * `accountLinker` has linked it: the message's company is known, the rules
 * have read it, and the model is asked for what they missed. Suggestions
 * are written to `account_commitment_suggestions` with the message's
 * mailbox, so only its readers see them; their dedupe key makes a retried
 * event write nothing twice. Messages from outside, messages with no
 * company and messages with no text are not read, and nothing is asked.
 */
import { newId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  accountCommitmentSuggestions,
  accountCommitments,
  contacts,
  eq,
  mailboxes,
  messages,
  threads,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { readStored, type BlobReader } from "../triage/read.ts";
import { commitmentsIn } from "./parse.ts";
import { draftMailboxes } from "./source.ts";
import { fromMailboxes } from "./store.ts";
import { SUGGEST_PROMPT_VERSION } from "./prompts/suggest-v1.ts";
import type { Known, Suggestion, SuggestInput, SuggestOutcome } from "./suggest.ts";

type MessageRow = Row<typeof messages>;

export interface SuggestDeps {
  readonly blobs: BlobReader;
  readonly logger: Logger;
  /** Asks the model, charged as the workspace's credits allow; `skipped` when it may not. */
  readonly ask: (input: SuggestInput) => Promise<SuggestOutcome | { kind: "no_credits" }>;
}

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
 * no mailbox. A teammate's private mailbox stays out of the prompt (CR-139).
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
    readonly origin: "model" | "reread" | "agent";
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
        promptVersion: origin === "model" ? SUGGEST_PROMPT_VERSION : null,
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

/** Asks for what the rules missed in `messageId`, and adds the suggestions to the batch. */
export async function suggestFromMessage(
  deps: SuggestDeps,
  repository: ScopedRepository,
  add: (query: ScopedQuery<unknown>) => void,
  ids: { readonly threadId: string; readonly messageId: string },
): Promise<number> {
  const [thread, message] = await Promise.all([
    one(repository.select(threads, { where: eq(threads.id, ids.threadId), limit: 1 })),
    one(repository.select(messages, { where: eq(messages.id, ids.messageId), limit: 1 })),
  ]);
  if (thread?.companyId == null || message?.direction !== "outbound" || message.rawKey === null)
    return 0;
  const companyId = thread.companyId;
  const read = await readStored(deps.blobs, message.rawKey).catch(() => null);
  if (read === null || read.text.trim() === "") return 0;
  const outcome = await deps.ask({
    subject: read.subject,
    text: read.text,
    ruled: commitmentsIn(read.text),
    known: await knownOf(repository, companyId, message.mailboxId),
  });
  if (outcome.kind !== "suggested") {
    deps.logger.info("accounts.suggestions_skipped", {
      reason: outcome.kind === "no_credits" ? "no_credits" : outcome.reason,
    });
    return 0;
  }
  const writes = await suggestionWrites(repository, {
    message,
    companyId,
    suggestions: outcome.suggestions,
    origin: "model",
  });
  for (const query of writes) add(query);
  if (writes.length > 0) deps.logger.info("accounts.suggested", { suggestions: writes.length });
  return writes.length;
}
