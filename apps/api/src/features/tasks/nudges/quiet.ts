/**
 * When someone who showed interest goes quiet (CR-196): our answer to them
 * starts the wait, kept in `follow_ups` with the kind `quiet`, and once the
 * day has come this looks again whether they still owe us a word.
 */
import { INBOX_PAGE_SIZE, NUDGE_AFTER_DAYS } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import {
  and,
  contacts,
  desc,
  drafts,
  eq,
  gt,
  inArray,
  meetings,
  messages,
  or,
  threads,
  triageResults,
  type Database,
  type Row,
  type ScopedRepository,
  type followUps,
} from "@ce/db";
import { arrivedAt } from "../../drafting/draft.ts";
import { isQuiet, newerTakesOver } from "../../drafting/owed.ts";
import { isSuppressed } from "../../suppression/index.ts";

const SATURDAY = 6;
const SUNDAY = 0;

/** The labels that say they may want it. */
const SHOWS_INTEREST: readonly string[] = ["interested", "meeting_request", "question"];

/** Drafts on their way: the conversation is not left alone. */
const OPEN_DRAFTS = ["drafting", "needs_input", "needs_approval", "approved", "sending"] as const;

/** NUDGE_AFTER_DAYS after `sentAt`, moved on to Monday from a weekend. */
export function quietDay(sentAt: number): string {
  const day = sentAt + NUDGE_AFTER_DAYS * MS_PER_DAY;
  const weekday = new Date(day).getUTCDay();
  const later = weekday === SATURDAY ? 2 : weekday === SUNDAY ? 1 : 0;
  return new Date(day + later * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Whether the reply is labelled as one that shows interest. */
async function showsInterest(repository: ScopedRepository, messageId: string): Promise<boolean> {
  const [label] = await repository.select(triageResults, {
    where: eq(triageResults.messageId, messageId),
    limit: 1,
  });
  return label?.status === "completed" && SHOWS_INTEREST.includes(label.intent ?? "");
}

type Waiting = Pick<Row<typeof followUps>, "threadId" | "messageId" | "contactId">;

/** Their newest message of the conversation that a person wrote, past automatic ones. */
async function newestReply(repository: ScopedRepository, threadId: string) {
  const inbound = await repository.select(messages, {
    where: and(eq(messages.threadId, threadId), eq(messages.direction, "inbound")),
    orderBy: [desc(messages.sentAt), desc(messages.createdAt)],
    limit: INBOX_PAGE_SIZE,
  });
  for (const message of inbound) {
    const [label] = await repository.select(triageResults, {
      where: eq(triageResults.messageId, message.id),
      limit: 1,
    });
    if (!isQuiet(label)) return message;
  }
  return null;
}

/**
 * Whom our message `sent` leaves with the next word: someone who showed
 * interest and got no nudge for that reply yet; null for anybody else.
 */
export async function reachedOut(
  repository: ScopedRepository,
  sent: Row<typeof messages>,
): Promise<(Waiting & { readonly mailboxId: string }) | null> {
  const { threadId } = sent;
  if (threadId === null) return null;
  const reply = await newestReply(repository, threadId);
  if (reply === null || arrivedAt(reply) > arrivedAt(sent)) return null;
  if (!(await showsInterest(repository, reply.id))) return null;
  const [[nudged], [thread]] = await Promise.all([
    repository.select(drafts, {
      where: and(eq(drafts.messageId, reply.id), eq(drafts.isNudge, true)),
      limit: 1,
    }),
    repository.select(threads, { where: eq(threads.id, threadId), limit: 1 }),
  ]);
  if (nudged !== undefined || thread === undefined) return null;
  const { contactId, mailboxId } = thread;
  return { threadId, messageId: reply.id, contactId, mailboxId };
}

/** Whether a meeting is booked since they wrote, by them or anyone at their company. */
async function booked(
  repository: ScopedRepository,
  who: { contactId: string | null; companyId: string | null; address: string },
  since: number,
): Promise<boolean> {
  const [meeting] = await repository.select(meetings, {
    where: and(
      eq(meetings.status, "booked"),
      gt(meetings.bookedAt, since),
      or(
        eq(meetings.address, who.address),
        who.contactId === null ? undefined : eq(meetings.contactId, who.contactId),
        who.companyId === null ? undefined : eq(meetings.companyId, who.companyId),
      ),
    ),
    limit: 1,
  });
  return meeting !== undefined;
}

/**
 * Whether the person of `waiting.messageId` still owes us an answer: they
 * showed interest and wrote nothing since, nothing is being written to them,
 * no meeting is booked, and they may still be written to.
 */
export async function stillQuiet(
  db: Database,
  workspaceId: Id<"ws">,
  waiting: Waiting,
): Promise<boolean> {
  const repository = db.forWorkspace(workspaceId);
  const [reply] = await repository.select(messages, {
    where: eq(messages.id, waiting.messageId),
    limit: 1,
  });
  if (reply === undefined || !(await showsInterest(repository, reply.id))) return false;
  const since = arrivedAt(reply);
  if (await newerTakesOver(repository, waiting.threadId, since)) return false;
  const [open] = await repository.select(drafts, {
    where: and(eq(drafts.threadId, waiting.threadId), inArray(drafts.status, [...OPEN_DRAFTS])),
    limit: 1,
  });
  if (open !== undefined) return false;
  const [contact] =
    waiting.contactId === null
      ? []
      : await repository.select(contacts, {
          where: eq(contacts.id, waiting.contactId),
          limit: 1,
        });
  if (contact?.status === "closed") return false;
  const address = reply.fromAddress.toLowerCase();
  const companyId = contact?.companyId ?? null;
  if (await booked(repository, { contactId: waiting.contactId, companyId, address }, since))
    return false;
  return !(await isSuppressed(db, address));
}
