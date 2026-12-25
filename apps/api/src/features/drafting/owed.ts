/**
 * Quiet messages and owed replies (CR-139). A prospect message whose triage
 * asks for no reply and closes nothing (an absence notice, an automatic
 * reply, a bounce) is quiet: it changes nothing the reply says. So a quiet
 * message newer than a real reply does not hold that reply's draft back,
 * and when a quiet message is triaged after the real reply's run already
 * stood aside for it, the reply still owed is drafted then.
 */
import { INBOX_PAGE_SIZE } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import {
  and,
  desc,
  drafts,
  eq,
  gt,
  lt,
  messages,
  triageResults,
  type Row,
  type ScopedRepository,
  inJsonList,
} from "@ce/db";
import { INTENT_TABLE, type TriageIntent } from "../triage/intents.ts";
import type { TriagedReply } from "./draft.ts";

type TriageRow = Row<typeof triageResults>;

/** Intents after which nothing may be sent in the thread. */
export const CLOSING_INTENTS: readonly string[] = ["not_interested", "unsubscribe"];

function replyOf(intent: string | null): "full" | "short" | "none" | null {
  if (intent === null || !(intent in INTENT_TABLE)) return null;
  return INTENT_TABLE[intent as TriageIntent].reply;
}

/** Triaged, asking for no reply, and closing nothing. */
export function isQuiet(result: TriageRow | undefined): boolean {
  return (
    result?.status === "completed" &&
    replyOf(result.intent) === "none" &&
    !CLOSING_INTENTS.includes(result.intent ?? "")
  );
}

async function resultsOf(repository: ScopedRepository, ids: readonly string[]) {
  if (ids.length === 0) return new Map<string, TriageRow>();
  const rows = await repository.select(triageResults, {
    where: inJsonList(triageResults.messageId, [...ids]),
  });
  return new Map(rows.map((row) => [row.messageId, row]));
}

export interface NewerMessages {
  /** A newer prospect message that is not quiet: it drafts (or discards) the reply itself. */
  readonly takesOver: boolean;
  /** The closing intent of a newer message already triaged as one, else null. */
  readonly closing: string | null;
}

/** What the thread's prospect messages newer than `basisAt` mean for a reply to an older one. */
export async function newerMessages(
  repository: ScopedRepository,
  threadId: string,
  basisAt: number,
): Promise<NewerMessages> {
  const newer = await repository.select(messages, {
    where: and(
      eq(messages.threadId, threadId),
      eq(messages.direction, "inbound"),
      gt(messages.sentAt, basisAt),
    ),
    limit: INBOX_PAGE_SIZE,
  });
  const results = await resultsOf(
    repository,
    newer.map((message) => message.id),
  );
  const closing = newer
    .map((message) => results.get(message.id))
    .find(
      (result) => result?.status === "completed" && CLOSING_INTENTS.includes(result.intent ?? ""),
    );
  return {
    takesOver: newer.some((message) => !isQuiet(results.get(message.id))),
    closing: closing?.intent ?? null,
  };
}

/** Whether a newer prospect message in the thread will draft (or discard) the reply itself. */
export async function newerTakesOver(
  repository: ScopedRepository,
  threadId: string,
  basisAt: number,
): Promise<boolean> {
  return (await newerMessages(repository, threadId, basisAt)).takesOver;
}

/**
 * The reply still owed when the quiet message `reply` is triaged: the
 * newest earlier prospect message, past any quiet ones, whose triage asked
 * for a reply that was never drafted. Null when there is none, or when an
 * earlier message closed the thread or still waits for its own triage.
 */
export async function owedReply(
  repository: ScopedRepository,
  reply: TriagedReply,
  basisAt: number,
): Promise<TriagedReply | null> {
  const earlier = await repository.select(messages, {
    where: and(
      eq(messages.threadId, reply.threadId),
      eq(messages.direction, "inbound"),
      lt(messages.sentAt, basisAt),
    ),
    orderBy: [desc(messages.sentAt)],
    limit: INBOX_PAGE_SIZE,
  });
  const results = await resultsOf(
    repository,
    earlier.map((message) => message.id),
  );
  for (const message of earlier) {
    const result = results.get(message.id);
    if (isQuiet(result)) continue;
    const mode = replyOf(result?.intent ?? null);
    if (result?.status !== "completed" || mode === null || mode === "none") return null;
    const [drafted] = await repository.select(drafts, {
      where: and(
        eq(drafts.messageId, message.id),
        eq(drafts.isHolding, false),
        eq(drafts.isNudge, false),
      ),
      limit: 1,
    });
    if (drafted !== undefined) return null;
    return {
      ...reply,
      messageId: message.id as Id<"msg">,
      intent: result.intent ?? "",
      reply: mode,
    };
  }
  return null;
}
