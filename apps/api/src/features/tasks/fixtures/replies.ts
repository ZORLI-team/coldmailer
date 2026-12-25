/**
 * Replies as tasks (CR-185), over drafting's harness (a real sync of the
 * fake mail servers, triage and drafting) and the task API's: a prospect
 * writes, the events run, and agents work under the mailbox owner's
 * sign-in. Model calls are recorded, and there must be none.
 */
import type { Id } from "@ce/core/ids";
import { asc, deadLetters, eq, outboxEvents, settings, tasks, type Row } from "@ce/db";
import { afterAll, beforeAll, expect } from "vitest";
import { deliver } from "../../../events/fixtures/messages.ts";
import { consumer } from "../../inbound/fixtures/inbound.ts";
import { setInboxClock } from "../../inbox/http/context.ts";
import {
  clock,
  connectedSmtp,
  later,
  provisionedWorkspace,
  replyTo,
  sendCold,
  triageRows,
  type ReadableMailbox,
  type SentCold,
} from "../../triage/fixtures/triage.ts";
import {
  companyFacts,
  defineSource,
  offerFacts,
  useDrafting,
} from "../../drafting/fixtures/drafting.ts";
import { useMailboxesApi } from "../../mailboxes/fixtures/mailboxes-api.ts";
import type { TaskOutcome } from "../work/answer.ts";
import { setTasksClock } from "../index.ts";
import { db, minute, useTasksOnly, Worker, type As } from "./tasks-api.ts";

export function useReplyTasks(): void {
  useMailboxesApi();
  // After the API's, so that the mail servers and the model network are drafting's.
  useDrafting();
  useTasksOnly();
  // The mail harness has a clock of its own, which everything here goes by.
  const previous: { tasks?: () => number; inbox?: () => number } = {};
  beforeAll(() => {
    previous.tasks = setTasksClock(() => clock.now());
    previous.inbox = setInboxClock(() => clock.now());
  });
  afterAll(() => {
    if (previous.tasks !== undefined) setTasksClock(previous.tasks);
    if (previous.inbox !== undefined) setInboxClock(previous.inbox);
  });
}

/** Lets time pass, then runs the every-minute job. */
export async function pass(ms: number): Promise<void> {
  clock.advance(ms);
  await minute(clock);
}

/** The owner of the harness's mailboxes. */
export const OWNER = "usr_owner";
const RELEVANT = new Set([
  "message.stored",
  "message.sent",
  "triage.needs_review",
  "triage.completed",
  "task.finished",
  "task.cancelled",
  "task.late",
  "draft.created",
  "contact.suppressed",
]);

const seen = new Set<string>();

/** Runs every event about replies and tasks that waits in the outbox, and those that follow. */
export async function settle(workspaceId: Id<"ws">): Promise<void> {
  const runtime = consumer();
  for (let round = 0; round < 10; round += 1) {
    const rows = await db()
      .forWorkspace(workspaceId)
      .select(outboxEvents, { orderBy: [asc(outboxEvents.createdAt), asc(outboxEvents.id)] });
    const due = rows.filter(({ id, type }) => RELEVANT.has(type) && !seen.has(id));
    if (due.length === 0) return;
    for (const row of due) {
      seen.add(row.id);
      const done = await deliver(runtime, eventOf(row));
      expect(done, row.type).toMatchObject({ acked: true });
    }
    const failed = await db().forWorkspace(workspaceId).select(deadLetters);
    // The product's notices need its sign-in service, which no test has.
    const ours = failed.filter(({ handler }) => !handler.startsWith("notifications."));
    expect(ours.map(({ handler, errorCode }) => `${handler}: ${errorCode}`)).toEqual([]);
  }
  throw new Error("the events never came to an end");
}

/** An outbox row as its queue carries it. */
export function eventOf(row: Row<typeof outboxEvents>) {
  const { id, type, version, occurredAt, workspaceId, subject, actor } = row;
  const { correlationId, causationId, payload } = row;
  return {
    id,
    type,
    version,
    occurredAt,
    workspaceId,
    subject,
    actor,
    correlationId,
    causationId,
    payload,
  };
}

export interface Conversation {
  readonly workspaceId: Id<"ws">;
  readonly owner: As;
  readonly mailbox: ReadableMailbox;
  readonly cold: SentCold;
}

export async function letAgentsReply(workspaceId: Id<"ws">, replies = true): Promise<void> {
  const repository = db().forWorkspace(workspaceId);
  await repository.delete(settings, eq(settings.section, "agent_work"));
  await repository.insert(settings, {
    section: "agent_work",
    value: { replies, research: false },
    version: 1,
    updatedBy: OWNER,
  });
}

/** A cold email sent from a workspace whose agents read and answer replies. */
export async function conversation(): Promise<Conversation> {
  defineSource("offer", offerFacts());
  defineSource("company", companyFacts());
  defineSource("scheduling", { bookingLink: "https://cal.example/sam" });
  const { workspaceId } = await provisionedWorkspace();
  await letAgentsReply(workspaceId);
  const mailbox = await connectedSmtp(workspaceId);
  const cold = await sendCold(mailbox);
  return { workspaceId, owner: { workspaceId, userId: OWNER }, mailbox, cold };
}

/** The prospect writes, and everything that follows from it by itself happens. */
export async function theyWrite({ workspaceId, mailbox, cold }: Conversation, text: string) {
  later();
  await replyTo(mailbox, cold, text, { quote: "Hi Priya, are you hiring?" });
  await settle(workspaceId);
}

export async function taskRows(workspaceId: Id<"ws">): Promise<Row<typeof tasks>[]> {
  return await db()
    .forWorkspace(workspaceId)
    .select(tasks, { orderBy: [asc(tasks.createdAt), asc(tasks.id)] });
}

/** The newest label of the conversation. */
export async function labelOf(workspaceId: Id<"ws">) {
  const row = (await triageRows(workspaceId)).at(-1);
  if (row === undefined) throw new Error("nothing was triaged");
  return row;
}

export const reading = (label: string, over: Record<string, unknown> = {}) =>
  Object.entries({
    label,
    wants_to_see: false,
    summary: "They ask whether it works with QuickBooks Online.",
    ...over,
  }).map(([name, value]) => ({ name, value }));

/** An answer that keeps every rule. */
export const ANSWERED = [
  {
    name: "answer",
    value:
      "Hi Priya,\n\nYes, InvoiceBot works with QuickBooks Online.\n\nWould a short call help? https://cal.example/sam",
  },
  { name: "facts", value: [{ fact: "It works with QuickBooks Online", label: "F2" }] },
];

export interface Taken {
  readonly worker: Worker;
  readonly task: { id: string; attempt: number };
  readonly work: NonNullable<TaskOutcome["work"]>;
}

/** The owner's agent takes the next task. */
export async function takeWork(owner: As): Promise<Taken> {
  const worker = new Worker(owner);
  const outcome = await worker.ask();
  expect(outcome.code, outcome.message).toBe("task.taken");
  if (outcome.task === undefined || outcome.work === undefined) throw new Error("no task came");
  return { worker, task: outcome.task, work: outcome.work };
}

/** An agent reads the newest reply and labels it. */
export async function readAs(
  { workspaceId, owner }: Conversation,
  label: string,
  over: Record<string, unknown> = {},
): Promise<TaskOutcome> {
  const { worker, task } = await takeWork(owner);
  const outcome = await worker.result(task, reading(label, over));
  await settle(workspaceId);
  return outcome;
}
