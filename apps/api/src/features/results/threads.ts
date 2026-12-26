/**
 * The threads behind a result (AC-F043-3): for one group (a persona, an
 * angle, a subject line, a step, a mailbox, a writer, or every send) and one
 * measure, the enrolments counted, newest first, each with its thread when it
 * has one. Sends are listed once per enrolment; replies, positive replies,
 * unsubscribes, bounces and booked meetings by the enrolment's outcome; drafts
 * by who wrote them. Only threads of the mailboxes the caller passes (those the member
 * may open) are answered; one not threaded yet is listed without a link.
 */
import { inJsonList, messages, resultEnrollments, type ScopedRepository } from "@ce/db";
import type { VisibleMailbox } from "../inbox/visible.ts";
import { type ListQuery } from "../../http/lists/index.ts";
import { foundPage, type Found, type FoundPage, type ThreadsQuery } from "./found.ts";

export interface ResultThread {
  enrollmentId: string | null;
  threadId: string | null;
  contactId: string | null;
  companyId: string | null;
  mailboxId: string | null;
  intent: string | null;
  at: number;
  /** Whether there is a thread to open. */
  readable: boolean;
}

/** Fills in each thread from its step messages (the first step when none is named). */
async function withThreads(workspace: ScopedRepository, found: Found[]): Promise<Found[]> {
  const keys = found
    .filter((each) => each.threadId === null && each.enrollmentId !== null)
    .map((each) => `${each.enrollmentId ?? ""}:1`);
  const ids = found.flatMap((each) => (each.messageId === null ? [] : [each.messageId]));
  if (keys.length === 0 && ids.length === 0) return found;
  const [byIdRows, byKeyRows] = await Promise.all([
    ids.length === 0 ? [] : workspace.select(messages, { where: inJsonList(messages.id, ids) }),
    keys.length === 0
      ? []
      : workspace.select(messages, { where: inJsonList(messages.idempotencyKey, keys) }),
  ]);
  const byId = new Map(byIdRows.map((row) => [row.id, row]));
  const byKey = new Map(byKeyRows.map((row) => [row.idempotencyKey ?? "", row]));
  return found.map((each) => {
    const message =
      each.messageId === null
        ? byKey.get(`${each.enrollmentId ?? ""}:1`)
        : byId.get(each.messageId);
    return {
      ...each,
      threadId: each.threadId ?? message?.threadId ?? null,
      mailboxId: each.mailboxId ?? message?.mailboxId ?? null,
    };
  });
}

/** One page of the threads behind a result. */
export async function resultThreads(
  workspace: ScopedRepository,
  query: ThreadsQuery,
  visible: readonly VisibleMailbox[],
  paging: ListQuery,
): Promise<{ items: ResultThread[] } & Omit<FoundPage, "rows">> {
  const { rows: found, ...next } = await foundPage(workspace, query, paging);
  const threaded = await withThreads(workspace, found);
  const enrollmentIds = [
    ...new Set(threaded.flatMap((each) => (each.enrollmentId === null ? [] : [each.enrollmentId]))),
  ];
  const facts =
    enrollmentIds.length === 0
      ? []
      : await workspace.select(resultEnrollments, {
          where: inJsonList(resultEnrollments.enrollmentId, enrollmentIds),
        });
  const byEnrollment = new Map(facts.map((row) => [row.enrollmentId, row]));
  const access = new Map(visible.map((mailbox) => [mailbox.id, mailbox.access]));
  const seen = new Set<string>();
  const items: ResultThread[] = [];
  for (const each of threaded) {
    const shown = each.mailboxId === null ? undefined : access.get(each.mailboxId);
    const once = each.enrollmentId ?? each.threadId ?? "";
    if (shown === undefined || seen.has(once)) continue;
    seen.add(once);
    const fact = each.enrollmentId === null ? undefined : byEnrollment.get(each.enrollmentId);
    items.push({
      enrollmentId: each.enrollmentId,
      threadId: each.threadId,
      contactId: fact?.contactId ?? null,
      companyId: fact?.companyId ?? null,
      mailboxId: each.mailboxId,
      intent: fact?.intent ?? null,
      at: each.at,
      readable: shown !== "metadata" && each.threadId !== null,
    });
  }
  return { items, ...next };
}
