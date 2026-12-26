/**
 * The reply check before every step (AC-F032-3, AC-F032-5): has a message
 * from outside been stored, since replies were last accounted for, in the
 * thread of this enrolment or of any enrolment of the same contact or
 * company? It reads the stored messages themselves, so a reply holds the
 * next step even before its `message.received` handler or triage has run.
 * Triage of one reply lets the enrolment go on only once every other reply
 * holding it is triaged too and none of them stops it (`settledThrough`);
 * an out-of-office pause starts only then too, so it never hides a reply
 * still waiting for triage.
 */
import { SEQUENCES_PAGE_SIZE } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import {
  and,
  asc,
  eq,
  gt,
  messages,
  threads,
  triageResults,
  type Database,
  type Row,
  inJsonList,
} from "@ce/db";
import { dayAfter } from "../triage/intents.ts";
import { relatedFirstMessages, workspaceOf, type EnrollmentRow } from "./store.ts";
import { defaultResumeAt } from "./timing.ts";
import { startOfLocalDay } from "./window.ts";
import { normalizeAddress } from "../suppression/address.ts";

export interface StoredReply {
  readonly messageId: Id<"msg">;
  readonly storedAt: number;
}

/** The replies holding the enrolment (stored since `repliesSeenAt`), oldest first, and its own thread. */
async function holdingReplies(db: Database, row: EnrollmentRow, limit: number) {
  const origins = await relatedFirstMessages(db, row);
  if (origins.length === 0) return { replies: [], ownThread: null };
  const workspace = db.forWorkspace(workspaceOf(row));
  const opened = await workspace.select(threads, {
    where: inJsonList(threads.originMessageId, origins),
  });
  const ownThread = opened.find((thread) => thread.originMessageId === row.firstMessageId);
  if (opened.length === 0) return { replies: [], ownThread: null };
  const replies: Row<typeof messages>[] = await workspace.select(messages, {
    where: and(
      inJsonList(
        messages.threadId,
        opened.map((thread) => thread.id),
      ),
      eq(messages.direction, "inbound"),
      gt(messages.createdAt, row.repliesSeenAt),
    ),
    orderBy: [asc(messages.createdAt)],
    limit,
  });
  return { replies, ownThread: ownThread?.id ?? null };
}

export async function newReplyFor(db: Database, row: EnrollmentRow): Promise<StoredReply | null> {
  const { replies } = await holdingReplies(db, row, 1);
  const [reply] = replies;
  return reply === undefined
    ? null
    : { messageId: reply.id as Id<"msg">, storedAt: reply.createdAt };
}

const CONTACT_STOP = "stop_contact";
const CONTACT_PAUSE = "pause_contact";
const COMPANY_ACTION = "stop_company";

/**
 * When an out-of-office pause ends: the start of `resumeOn` (the day after
 * the return date) in the contact's time zone, not at UTC midnight (CR-139),
 * or the default.
 */
export function outOfOfficeResumeAt(
  storedAt: number,
  resumeOn: string | null,
  timeZone: string,
): number {
  return resumeOn === null ? defaultResumeAt(storedAt) : startOfLocalDay(resumeOn, timeZone);
}

export interface Settled {
  /** Replies stored up to this time no longer hold the enrolment. */
  readonly through: number;
  /** The end of an out-of-office pause one of them asked of its own contact, or null. */
  readonly resumeAt: number | null;
}

/**
 * After triage of the reply `triaged` (stored at `triagedAt`) let it go on
 * (or start its out-of-office pause), up to which time are the replies
 * holding the enrolment accounted for (AC-F032-5)? Null while any other
 * reply holding it waits for its own triage (none yet, or a person must
 * pick), or was decided in a way that stops this enrolment (its own handler
 * does that, and may not have run yet): the enrolment stays held, and the
 * last of those replies' triage lets it go. Otherwise the newest of them, so
 * none holds it again, with the latest end of any out-of-office pause one of
 * them asked of the enrolment's own contact (the pause starts here, whether
 * or not that reply's handler has run).
 */
export async function settledThrough(
  db: Database,
  row: EnrollmentRow,
  triaged: Id<"msg">,
  triagedAt: number,
): Promise<Settled | null> {
  const { replies, ownThread } = await holdingReplies(db, row, SEQUENCES_PAGE_SIZE + 1);
  if (replies.length > SEQUENCES_PAGE_SIZE) return null;
  const others = replies.filter((reply) => reply.id !== triaged);
  if (others.length === 0) return { through: triagedAt, resumeAt: null };
  const results = await db.forWorkspace(workspaceOf(row)).select(triageResults, {
    where: inJsonList(
      triageResults.messageId,
      others.map((reply) => reply.id),
    ),
  });
  const decided = new Map(results.map((result) => [result.messageId, result]));
  let through = triagedAt;
  let resumeAt: number | null = null;
  for (const reply of others) {
    const result = decided.get(reply.id);
    if (result?.status !== "completed" || result.actions.includes(COMPANY_ACTION)) return null;
    const own = reply.threadId === ownThread || normalizeAddress(reply.fromAddress) === row.address;
    if (own && result.actions.includes(CONTACT_STOP)) return null;
    if (own && result.actions.includes(CONTACT_PAUSE)) {
      const returnDate = result.details?.returnDate ?? null;
      const until = outOfOfficeResumeAt(
        reply.createdAt,
        returnDate === null ? null : dayAfter(returnDate),
        row.timeZone,
      );
      resumeAt = Math.max(resumeAt ?? until, until);
    }
    through = Math.max(through, reply.createdAt);
  }
  return { through, resumeAt };
}
