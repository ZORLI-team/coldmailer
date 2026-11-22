/**
 * The thread matcher (AC-F025-2, docs/REFERENCE.md): a message joins a
 * thread of its mailbox by, in order,
 *
 * 1. `references`: its In-Reply-To, then its References (newest first), and
 *    for a delivery report the bounced message's id, against the stored
 *    Message-IDs. A stored message that has no thread yet (a send the
 *    `message.sent` handler has not threaded) becomes the thread's origin;
 * 2. `provider_thread`: the provider's thread id (Gmail);
 * 3. `sender_subject`: the subject without reply prefixes, in a thread the
 *    sender takes part in (for mail the mailbox sent: one of its recipients).
 *
 * No match means the message is not in a thread the workspace started; the
 * outreach filter (`ingest.ts`) then decides whether it opens a new thread.
 */
import type { Id } from "@ce/core/ids";
import type { ScopedRepository } from "@ce/db";
import {
  messagesByRfcIds,
  threadById,
  threadByProviderId,
  threadBySubject,
  type MessageRow,
  type ThreadRow,
} from "./thread-store.ts";

export type MatchRule = "references" | "provider_thread" | "sender_subject" | "new_thread";

export type ThreadMatch =
  | { readonly kind: "thread"; readonly thread: ThreadRow; readonly rule: MatchRule }
  | { readonly kind: "origin"; readonly origin: MessageRow; readonly rule: "references" };

export interface MatchInput {
  readonly mailboxId: Id<"mbx">;
  /** Message-IDs to look for, the most telling first. */
  readonly references: readonly string[];
  readonly providerThreadId: string | null;
  readonly subjectKey: string;
  /** Whose participation the subject rule asks for. */
  readonly counterparts: readonly string[];
}

export interface MatchResult {
  readonly match: ThreadMatch | null;
  /** The stored messages the references named (a delivery report's bounced message among them). */
  readonly referenced: readonly MessageRow[];
}

async function byReferences(
  workspace: ScopedRepository,
  input: MatchInput,
  referenced: readonly MessageRow[],
): Promise<ThreadMatch | null> {
  for (const id of input.references) {
    const row = referenced.find((message) => message.rfcMessageId === id);
    if (row === undefined) continue;
    const thread = row.threadId === null ? null : await threadById(workspace, row.threadId);
    return thread === null
      ? { kind: "origin", origin: row, rule: "references" }
      : { kind: "thread", thread, rule: "references" };
  }
  return null;
}

export async function matchThread(
  workspace: ScopedRepository,
  input: MatchInput,
): Promise<MatchResult> {
  const { mailboxId } = input;
  const referenced =
    input.references.length === 0
      ? []
      : await messagesByRfcIds(workspace, mailboxId, input.references);
  const byReference = await byReferences(workspace, input, referenced);
  if (byReference !== null) return { match: byReference, referenced };
  if (input.providerThreadId !== null) {
    const thread = await threadByProviderId(workspace, mailboxId, input.providerThreadId);
    if (thread !== null)
      return { match: { kind: "thread", thread, rule: "provider_thread" }, referenced };
  }
  const thread = await threadBySubject(workspace, mailboxId, input.subjectKey, input.counterparts);
  return {
    match: thread === null ? null : { kind: "thread", thread, rule: "sender_subject" },
    referenced,
  };
}
