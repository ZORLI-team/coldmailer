/**
 * Drafting a reply when a message is triaged (F-029), and outdating waiting
 * drafts when the prospect writes again (AC-F029-4; docs/REFERENCE.md,
 * Approval: "a new prospect message moves any waiting draft back to
 * drafting"). Both add their rows and events to the handler's batch.
 *
 * On `triage.completed` for the thread's newest message from the prospect:
 * an intent whose reply is drafted (`full` or `short`) writes the thread's
 * waiting draft again (or a new one); `not_interested` and `unsubscribe`
 * discard it (nothing must go out); other intents with no reply (an
 * absence notice, an automatic reply, a bounce) give the draft back the
 * state it waited in, since they change nothing it says.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  and,
  desc,
  drafts,
  eq,
  inArray,
  lt,
  messages,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import type { ModelRunner } from "../models/index.ts";
import type { BlobReader } from "../triage/read.ts";
import { buildContext } from "./context/build.ts";
import type { DraftingSources } from "./context/sources.ts";
import { emitOutdated } from "./events.ts";
import { generateDraft } from "./generate.ts";
import { CLOSING_INTENTS, newerTakesOver, owedReply } from "./owed.ts";
import {
  latestVersionOf,
  WAITING_STATUSES,
  writeRun,
  type BatchSink,
  type DraftRow,
  type Landed,
} from "./store.ts";

export interface DraftingDeps {
  readonly runner: ModelRunner;
  readonly blobs: BlobReader;
  readonly logger: Logger;
  readonly sources?: DraftingSources | undefined;
}

export interface TriagedReply {
  readonly workspaceId: Id<"ws">;
  readonly messageId: Id<"msg">;
  readonly threadId: Id<"thr">;
  readonly mailboxId: Id<"mbx">;
  readonly contactId: Id<"ct"> | null;
  readonly companyId: Id<"co"> | null;
  readonly intent: string;
  readonly reply: "full" | "short" | "none";
  readonly correlationId: string;
}

export function arrivedAt(row: Pick<Row<typeof messages>, "sentAt" | "createdAt">): number {
  return row.sentAt ?? row.createdAt;
}

async function waitingDrafts(repository: ScopedRepository, threadId: string): Promise<DraftRow[]> {
  return await repository.select(drafts, {
    where: and(eq(drafts.threadId, threadId), inArray(drafts.status, [...WAITING_STATUSES])),
    orderBy: [desc(drafts.basisAt)],
  });
}

/** Discards waiting drafts (`reason`), or gives drafts being redrafted back the state they waited in. */
function settle(
  repository: ScopedRepository,
  sink: BatchSink,
  waiting: readonly DraftRow[],
  outcome: { discard: boolean; reason: string },
): void {
  for (const draft of waiting) {
    const changes = outcome.discard
      ? { status: "discarded" as const, statusReason: outcome.reason }
      : draft.status !== "drafting"
        ? null
        : // Back to where it waited: one waiting for input (a reason kept) never becomes approvable (CR-139).
          draft.version > 0 && draft.failedChecks.length === 0 && draft.statusReason === null
          ? { status: "needs_approval" as const, statusReason: null }
          : { status: "needs_input" as const, statusReason: draft.statusReason ?? "check_failed" };
    if (changes !== null)
      sink.add(
        repository.update(
          drafts,
          changes,
          // Only from the state it was read in: never over an approval made since (CR-139).
          and(
            eq(drafts.id, draft.id),
            eq(drafts.version, draft.version),
            eq(drafts.status, draft.status),
          ),
        ),
      );
  }
}

/** Drafts (or redrafts, discards or restores) the thread's reply after triage; null when nothing was written. */
export async function draftReply(
  load: () => Promise<DraftingDeps>,
  repository: ScopedRepository,
  sink: BatchSink,
  reply: TriagedReply,
): Promise<Landed | null> {
  const [basis] = await repository.select(messages, {
    where: eq(messages.id, reply.messageId),
    limit: 1,
  });
  if (basis === undefined) return null;
  const basisAt = arrivedAt(basis);
  // A newer message from the prospect is triaged too; its run drafts the reply, unless it is
  // quiet (an absence notice, an automatic reply), which changes nothing the reply says (CR-139).
  if (await newerTakesOver(repository, reply.threadId, basisAt)) return null;
  const waiting = (await waitingDrafts(repository, reply.threadId)).filter(
    (draft) => draft.basisAt <= basisAt,
  );
  if (reply.reply === "none") {
    const closing = CLOSING_INTENTS.includes(reply.intent);
    settle(repository, sink, waiting, { discard: closing, reason: reply.intent });
    // A real reply whose run stood aside for this quiet message is drafted now (CR-139).
    const owed = closing ? null : await owedReply(repository, reply, basisAt);
    return owed === null ? null : await draftReply(load, repository, sink, owed);
  }
  const existing = waiting[0] ?? null;
  if (
    existing?.messageId === reply.messageId &&
    existing.intent === reply.intent &&
    existing.status !== "drafting"
  )
    return null;
  const mode = reply.reply;
  const deps = await load();
  const built = await buildContext(
    { repository, blobs: deps.blobs, sources: deps.sources },
    { ...reply, mode },
  );
  const generation = await generateDraft(
    deps.runner,
    {
      workspaceId: reply.workspaceId,
      scope: { mailboxId: reply.mailboxId },
      actor: null,
      correlationId: reply.correlationId,
    },
    built.context,
  );
  if (existing !== null && existing.messageId !== reply.messageId && existing.status !== "drafting")
    emitOutdated(sink, existing, reply.messageId);
  // Older waiting drafts in the thread (from races) are folded into this one.
  settle(repository, sink, waiting.slice(1), { discard: true, reason: "superseded" });
  const landed = writeRun(repository, sink, {
    existing,
    latest: existing === null ? 0 : await latestVersionOf(repository, existing.id),
    basis: {
      threadId: reply.threadId,
      mailboxId: reply.mailboxId,
      messageId: reply.messageId,
      basisAt,
      contactId: reply.contactId,
      companyId: reply.companyId,
      intent: reply.intent,
      mode,
    },
    context: built.context,
    generation,
    cause: existing === null ? "triage" : "redraft",
    requestedBy: "system",
    instruction: null,
  });
  deps.logger.info("drafting.drafted", {
    status: landed.status,
    reason: landed.reason,
    attempts: generation.attempts.length,
    trims: built.context.trims.length,
  });
  return landed;
}

/** Moves the thread's waiting drafts older than `message` back to drafting (AC-F029-4). */
export async function outdateDrafts(
  repository: ScopedRepository,
  sink: BatchSink,
  message: { id: Id<"msg">; threadId: Id<"thr">; at: number; now: number },
): Promise<number> {
  const rows = await repository.select(drafts, {
    where: and(
      eq(drafts.threadId, message.threadId),
      inArray(drafts.status, ["needs_input", "needs_approval"]),
      lt(drafts.basisAt, message.at),
    ),
  });
  for (const draft of rows) {
    sink.add(
      repository.update(
        drafts,
        { status: "drafting", outdatedAt: message.now },
        and(
          eq(drafts.id, draft.id),
          eq(drafts.version, draft.version),
          eq(drafts.status, draft.status),
        ),
      ),
    );
    emitOutdated(sink, draft, message.id);
  }
  return rows.length;
}
