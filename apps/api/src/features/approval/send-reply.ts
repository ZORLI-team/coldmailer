/**
 * Sending a released reply (AC-F030-2, AC-F030-3; docs/REFERENCE.md,
 * Approval): on `draft.released`, the approved version goes out with
 * `send()` in the prospect's thread from the receiving mailbox (In-Reply-To
 * and References from their message, Gmail's thread id, "Re:" subject, the
 * mailbox owner's signature, Reply All's recipients: `./reply-recipients.ts`), under the key `<draft id>:<version>`, so a
 * redelivery never sends twice. What happened is written to the handler's
 * batch:
 *
 * - sent: the approval keeps the message and the time, the draft is `sent`;
 * - deferred (pacing): the approval waits again until the slot (it can be
 *   undone until then) and the coordinator holds it;
 * - blocked: a suppressed recipient discards the draft (`draft.discarded`);
 *   any other refusal (mailbox paused, domain failing) gives it back to
 *   Needs approval with the reason, and its reminders start again;
 * - failed: retryable failures retry the event, and give it back once the
 *   retries ran out (`giveBackReply`, CR-220); others give it back;
 * - the prospect wrote again first: nothing is sent; the draft is outdated
 *   (redrafted when the new message is triaged), or discarded when a newer
 *   draft already answers it.
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  and,
  draftApprovals,
  drafts,
  eq,
  gt,
  mailboxes,
  messages,
  threads,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import type { OutboundMessage, SendOutcome } from "../send/index.ts";
import { newerMessages } from "../drafting/index.ts";
import { ownershipOf } from "./access.ts";
import { APPROVAL_ERRORS } from "./errors.ts";
import { replyRecipients } from "./reply-recipients.ts";
import { draftIds } from "./events.ts";
import type { ReplyHold } from "./hold/holds.ts";
import {
  findApproval,
  findDraft,
  replyKeyOf,
  versionOf,
  type ApprovalRow,
  type DraftRow,
} from "./store.ts";

export interface ReplyDeps {
  readonly workspaceId: Id<"ws">;
  readonly correlationId: string;
  readonly repository: ScopedRepository;
  add(query: ScopedQuery<unknown>): void;
  emit(type: string, subject: string, payload: Record<string, unknown>): void;
  /** `send()` with its context. */
  send(message: OutboundMessage): Promise<SendOutcome>;
  /** Holds the approval on the mailbox's coordinator. */
  hold(hold: ReplyHold): Promise<void>;
  /** Restarts the draft's reminders from now (instance rows, their own batch). */
  waitAgain(draft: DraftRow): Promise<void>;
  /** Whether an address is on the suppression list (a copied colleague who is is left out). */
  suppressed(address: string): Promise<boolean>;
  readonly now: () => number;
  readonly logger: Logger;
}

export type ReplyResult = SendOutcome["outcome"] | "stale" | "outdated";

const RE = /^re:/i;
const SUBJECT_SLOT = "reply_subject";

function replySubject(subject: string): string {
  return RE.test(subject.trim()) ? subject.trim() : `Re: ${subject.trim()}`;
}

/** The outbound message of the draft's approved version, in its thread. */
async function replyOf(deps: ReplyDeps, draft: DraftRow, approval: ApprovalRow) {
  const { repository } = deps;
  const [[basis], [thread], [mailbox], version, owner] = await Promise.all([
    repository.select(messages, { where: eq(messages.id, draft.messageId), limit: 1 }),
    repository.select(threads, { where: eq(threads.id, draft.threadId), limit: 1 }),
    repository.select(mailboxes, { where: eq(mailboxes.id, draft.mailboxId), limit: 1 }),
    versionOf(repository, draft.id, approval.version),
    ownershipOf(repository, draft.mailboxId),
  ]);
  if (basis === undefined || version === null) return null;
  const references = [...new Set([...basis.references, basis.rfcMessageId])];
  const { to, cc } = await replyRecipients(basis, mailbox?.address ?? null, (address) =>
    deps.suppressed(address),
  );
  return {
    workspaceId: deps.workspaceId,
    mailboxId: draft.mailboxId as Id<"mbx">,
    idempotencyKey: replyKeyOf(draft.id, approval.version),
    purpose: "reply",
    to: [...to],
    cc: [...cc],
    // The prospect's subject goes in as a value, never as template text: a `{{` they
    // wrote would otherwise make the reply impossible to send (CR-139).
    template: { kind: "inline", subject: `{{${SUBJECT_SLOT}}}`, body: version.body },
    values: {
      data: { [SUBJECT_SLOT]: replySubject(thread?.subject ?? basis.subject) },
      ai: {},
    },
    thread: {
      threadId: draft.threadId,
      inReplyTo: basis.rfcMessageId,
      references,
      providerThreadId: thread?.providerThreadId ?? basis.providerThreadId,
    },
    senderUserId: owner?.ownerId ?? null,
    actor: approval.approvedBy,
    askedAt: approval.approvedAt,
    correlationId: deps.correlationId,
    causationId: approval.id as Id<"evt">,
  } satisfies OutboundMessage;
}

/**
 * Nothing is sent when the prospect wrote after the message the draft
 * answers, unless all they sent since is quiet (an absence notice, an
 * automatic reply), which changes nothing the reply says. The draft is
 * discarded when a newer draft answers them or they closed the thread,
 * else it goes back to drafting for the newer message's run (CR-139).
 */
async function outdatedBy(deps: ReplyDeps, draft: DraftRow, approval: ApprovalRow) {
  const { repository } = deps;
  const [newer] = await repository.select(messages, {
    where: and(
      eq(messages.threadId, draft.threadId),
      eq(messages.direction, "inbound"),
      gt(messages.sentAt, draft.basisAt),
    ),
    limit: 1,
  });
  if (newer === undefined) return false;
  const since = await newerMessages(repository, draft.threadId, draft.basisAt);
  if (!since.takesOver) return false;
  const [newerDraft] = await repository.select(drafts, {
    where: and(eq(drafts.threadId, draft.threadId), gt(drafts.basisAt, draft.basisAt)),
    limit: 1,
  });
  settle(deps, approval, { state: "cancelled" });
  const sending = and(eq(drafts.id, draft.id), eq(drafts.status, "sending"));
  const reason = newerDraft === undefined ? since.closing : "superseded";
  if (reason !== null) {
    deps.add(repository.update(drafts, { status: "discarded", statusReason: reason }, sending));
    // A thread the prospect closed is discarded as drafting discards one: no event.
    if (reason === "superseded")
      deps.emit("draft.discarded", `draft:${draft.id}`, {
        ...draftIds(draft),
        version: draft.version,
        reason,
      });
  } else {
    deps.add(repository.update(drafts, { status: "drafting", outdatedAt: deps.now() }, sending));
    deps.emit("draft.outdated", `draft:${draft.id}`, {
      ...draftIds(draft),
      messageId: newer.id,
      version: draft.version,
    });
  }
  return true;
}

function settle(
  deps: Pick<ReplyDeps, "add" | "repository">,
  approval: ApprovalRow,
  changes: Partial<Pick<ApprovalRow, "state" | "sentAt" | "messageId" | "outcomeCode" | "sendAt">>,
): void {
  deps.add(
    deps.repository.update(
      draftApprovals,
      changes,
      and(eq(draftApprovals.id, approval.id), eq(draftApprovals.state, "released")),
    ),
  );
}

function draftTo(
  deps: Pick<ReplyDeps, "add" | "repository">,
  draft: DraftRow,
  changes: Partial<DraftRow>,
): void {
  deps.add(
    deps.repository.update(
      drafts,
      changes,
      and(eq(drafts.id, draft.id), eq(drafts.status, "sending")),
    ),
  );
}

/** What finishing a reply after the fact needs. */
export type FinishDeps = Pick<ReplyDeps, "add" | "repository" | "waitAgain">;

/** The approved reply did not go: the draft waits for its approver again, reminders and all. */
export async function giveBackReply(
  deps: FinishDeps,
  draft: DraftRow,
  approval: ApprovalRow,
  code: string,
): Promise<void> {
  settle(deps, approval, { state: "failed", outcomeCode: code });
  draftTo(deps, draft, { status: "needs_approval", statusReason: "send_failed" });
  await deps.waitAgain(draft);
}

/** The approved reply went out: the approval keeps the message and the time. */
export function replyWent(
  deps: Pick<ReplyDeps, "add" | "repository">,
  draft: DraftRow,
  approval: ApprovalRow,
  sent: { readonly sentAt: number; readonly messageId: string },
): void {
  settle(deps, approval, { state: "sent", sentAt: sent.sentAt, messageId: sent.messageId });
  draftTo(deps, draft, { status: "sent", statusReason: null });
}

/** Sends the released approval's reply; see the module comment. */
export async function sendReleased(
  deps: ReplyDeps,
  released: { draftId: string; approvalId: string },
): Promise<ReplyResult> {
  const approval = await findApproval(deps.repository, released.approvalId);
  const draft = await findDraft(deps.repository, released.draftId);
  if (
    approval?.state !== "released" ||
    draft.status !== "sending" ||
    draft.version !== approval.version
  )
    return "stale";
  if (await outdatedBy(deps, draft, approval)) return "outdated";
  const message = await replyOf(deps, draft, approval);
  if (message === null) {
    settle(deps, approval, { state: "failed", outcomeCode: "reply.thread_missing" });
    draftTo(deps, draft, { status: "needs_approval", statusReason: "send_failed" });
    await deps.waitAgain(draft);
    return "failed";
  }
  const outcome = await deps.send(message);
  switch (outcome.outcome) {
    case "sent":
    case "already_sent":
      replyWent(deps, draft, approval, outcome);
      break;
    case "in_progress":
      throw new AppError(APPROVAL_ERRORS.sendInProgress, { details: { draftId: draft.id } });
    case "deferred":
      settle(deps, approval, { state: "pending", sendAt: outcome.retryAt });
      draftTo(deps, draft, { status: "approved" });
      await deps.hold({
        workspaceId: deps.workspaceId,
        mailboxId: draft.mailboxId as Id<"mbx">,
        draftId: draft.id as Id<"drf">,
        approvalId: approval.id as Id<"evt">,
        dueAt: outcome.retryAt,
        correlationId: deps.correlationId,
      });
      break;
    case "blocked":
      settle(deps, approval, { state: "blocked", outcomeCode: outcome.code });
      if (outcome.reason === "suppressed") {
        draftTo(deps, draft, { status: "discarded", statusReason: "suppressed" });
        deps.emit("draft.discarded", `draft:${draft.id}`, {
          ...draftIds(draft),
          version: draft.version,
          reason: "suppressed",
        });
      } else {
        draftTo(deps, draft, { status: "needs_approval", statusReason: "send_blocked" });
        await deps.waitAgain(draft);
      }
      break;
    case "failed":
      if (outcome.retryable)
        throw new AppError(APPROVAL_ERRORS.sendFailed, { details: { code: outcome.code } });
      await giveBackReply(deps, draft, approval, outcome.code);
      break;
  }
  deps.logger.info("approval.reply_sent", { outcome: outcome.outcome });
  return outcome.outcome;
}
