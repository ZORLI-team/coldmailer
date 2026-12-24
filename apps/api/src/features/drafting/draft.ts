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
 *
 * Who writes is the caller's: drafting's model, or an agent (CR-185), whose
 * text comes later, so its writer first answers that there is none yet.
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
import type { DraftingContext } from "./context/layers.ts";
import type { DraftingSources } from "./context/sources.ts";
import { emitOutdated } from "./events.ts";
import { generateDraft, type Generation } from "./generate.ts";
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

/** A reply's text with what it was written from. */
export interface WrittenReply {
  readonly context: DraftingContext;
  readonly generation: Generation;
  readonly requestedBy: string;
  readonly promptVersion?: string | undefined;
}

/** Writes the text of `reply`; null when it is not written now. */
export type ReplyWriter = (
  reply: TriagedReply & { readonly mode: "full" | "short" },
) => Promise<WrittenReply | null>;

export function arrivedAt(row: Pick<Row<typeof messages>, "sentAt" | "createdAt">): number {
  return row.sentAt ?? row.createdAt;
}

async function waitingDrafts(repository: ScopedRepository, threadId: string): Promise<DraftRow[]> {
  return await repository.select(drafts, {
    where: and(eq(drafts.threadId, threadId), inArray(drafts.status, [...WAITING_STATUSES])),
    orderBy: [desc(drafts.basisAt)],
  });
}

const SUPERSEDED = { discard: true, reason: "superseded" } as const;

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

/** Drafting's own writer: the context layers, the model and its checks. */
const modelWriter =
  (load: () => Promise<DraftingDeps>, repository: ScopedRepository): ReplyWriter =>
  async (reply) => {
    const { runner, blobs, logger, sources } = await load();
    const { context } = await buildContext({ repository, blobs, sources }, reply);
    const generation = await generateDraft(
      runner,
      {
        workspaceId: reply.workspaceId,
        scope: { mailboxId: reply.mailboxId },
        actor: null,
        correlationId: reply.correlationId,
      },
      context,
    );
    logger.info("drafting.drafted", {
      failure: generation.failure,
      attempts: generation.attempts.length,
      trims: context.trims.length,
    });
    return { context, generation, requestedBy: "system" };
  };

/** Drafts (or redrafts, discards or restores) the thread's reply after triage; null when nothing was written. */
export async function draftReply(
  load: () => Promise<DraftingDeps>,
  repository: ScopedRepository,
  sink: BatchSink,
  reply: TriagedReply,
): Promise<Landed | null> {
  return await landReply(modelWriter(load, repository), repository, sink, reply);
}

/** As `draftReply`, with the text from `write`. */
export async function landReply(
  write: ReplyWriter,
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
  const open = (await waitingDrafts(repository, reply.threadId)).filter(
    (draft) => draft.basisAt <= basisAt,
  );
  if (reply.reply === "none") {
    const closing = CLOSING_INTENTS.includes(reply.intent);
    settle(repository, sink, open, { discard: closing, reason: reply.intent });
    // A real reply whose run stood aside for this quiet message is drafted now (CR-139).
    const owed = closing ? null : await owedReply(repository, reply, basisAt);
    return owed === null ? null : await landReply(write, repository, sink, owed);
  }
  const waiting = open.filter(({ isHolding }) => !isHolding);
  const existing = waiting[0] ?? null;
  if (
    existing?.messageId === reply.messageId &&
    existing.intent === reply.intent &&
    existing.status !== "drafting"
  )
    return null;
  const mode = reply.reply;
  const written = await write({ ...reply, mode });
  if (written === null) return null;
  if (existing !== null && existing.messageId !== reply.messageId && existing.status !== "drafting")
    emitOutdated(sink, existing, reply.messageId);
  // Older waiting drafts in the thread (from races) are folded into this one, and a holding
  // reply nobody approved yet has nothing left to hold.
  settle(
    repository,
    sink,
    open.filter((draft) => draft !== existing),
    SUPERSEDED,
  );
  return writeRun(repository, sink, {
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
    ...written,
    cause: existing === null ? "triage" : "redraft",
    instruction: null,
  });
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
  // They wrote again before the short reply went out: only an answer is worth sending now.
  settle(
    repository,
    sink,
    rows.filter(({ isHolding }) => isHolding),
    SUPERSEDED,
  );
  for (const draft of rows.filter(({ isHolding }) => !isHolding)) {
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
