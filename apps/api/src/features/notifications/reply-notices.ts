/**
 * Notifications about replies (AC-F031-1): an interested reply or a meeting
 * request (triage's `notify_owner`, docs/REFERENCE.md Triage), a draft that
 * waits for approval or needs input, the approval reminder and its
 * escalation (T-036). The mailbox's owner is told, with the thread's subject
 * and a link to it; admins hear of an escalation without the subject, since
 * a private mailbox's content is its owner's (CL-SEC-05). A label a
 * person set by hand (CR-139) tells only the mailbox's owner, and not when
 * the owner set it: the reply was already announced when it came in.
 */
import {
  APPROVAL_ESCALATE_HOURS,
  TASK_LATE_AGAIN_HOURS,
  TASK_UNATTENDED_HOURS,
} from "@ce/core/constants";
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { MS_PER_HOUR } from "@ce/core/time";
import { APP_ROUTES } from "@ce/core/app-routes";
import { and, asc, eq, gt, lte, ne, taskHistory, tasks } from "@ce/db";
import { z } from "zod";
import type { HandlerContext } from "../../events/registry.ts";
import type { Notification } from "./deliver.ts";
import { mailboxFacts, threadSubject } from "./facts.ts";

const thread = { threadId: idSchema("thr"), mailboxId: idSchema("mbx") };
const triaged = z.object({
  ...thread,
  intent: z.string(),
  actions: z.array(z.string()),
  source: z.string(),
});
const drafted = z.object({
  ...thread,
  status: z.enum(["needs_approval", "needs_input"]),
  reason: z.string().nullable(),
  cause: z.string(),
});
const waiting = z.object({ ...thread, approverId: z.string().min(1).nullable() });

const NOTIFY_OWNER = "notify_owner";
/** A person's own rewrite: they are looking at the draft already. */
const REWRITE = "rewrite";

const linkTo = (threadId: string) => `${APP_ROUTES.inbox}?thread=${threadId}`;
const quoted = (subject: string | null) => (subject === null ? "a thread" : `"${subject}"`);

async function aboutThread(
  context: HandlerContext,
  payload: { readonly threadId: string; readonly mailboxId: string },
) {
  const [subject, mailbox] = await Promise.all([
    threadSubject(context.repository, payload.threadId),
    mailboxFacts(context.repository, payload.mailboxId),
  ]);
  // A private mailbox waiting for a new owner is told to the admins, without its content.
  const unowned = mailbox.ownerId === null && mailbox.scope === "personal";
  return { subject: unowned ? null : subject, mailbox };
}

export async function interestedReply(
  event: EventEnvelope,
  context: HandlerContext,
): Promise<Notification | null> {
  const payload = parseWith(triaged, event.payload, { source: "triage.completed payload" });
  if (!payload.actions.includes(NOTIFY_OWNER)) return null;
  const { subject, mailbox } = await aboutThread(context, payload);
  const relabelled = payload.source === "person" || payload.source === "agent";
  if (relabelled && event.actor === mailbox.ownerId) return null;
  const title =
    payload.intent === "meeting_request" ? "A prospect asked to meet" : "A prospect is interested";
  const where = mailbox.address === null ? "" : ` in ${mailbox.address}`;
  const text = `Reply to ${quoted(subject)}${where}.`;
  return {
    kind: "reply_interested",
    audience: { kind: "people", userIds: [mailbox.ownerId] },
    data: { title, message: text, link: linkTo(payload.threadId), intent: payload.intent },
  };
}

const INPUT_REASONS: Readonly<Record<string, string>> = {
  check_failed: "it did not pass its checks",
  // From before the built-in AI was removed (CR-186).
  invalid_output: "it could not be written",
  no_model: "it could not be written",
  spend_cap: "it could not be written",
};

export async function draftCreated(
  event: EventEnvelope,
  context: HandlerContext,
): Promise<Notification | null> {
  const payload = parseWith(drafted, event.payload, { source: "draft.created payload" });
  if (payload.cause === REWRITE) return null;
  const { subject, mailbox } = await aboutThread(context, payload);
  const audience = { kind: "people", userIds: [mailbox.ownerId] } as const;
  const link = linkTo(payload.threadId);
  if (payload.status === "needs_approval")
    return {
      kind: "draft_needs_approval",
      audience,
      data: {
        title: "A reply is ready for approval",
        message: `Reply to ${quoted(subject)}.`,
        link,
      },
    };
  const why = INPUT_REASONS[payload.reason ?? ""] ?? "it could not be finished";
  return {
    kind: "draft_needs_input",
    audience,
    data: {
      title: "A reply needs your input",
      message: `The reply to ${quoted(subject)} needs you: ${why}.`,
      link,
    },
  };
}

export async function approvalReminded(
  event: EventEnvelope,
  context: HandlerContext,
): Promise<Notification> {
  const payload = parseWith(waiting, event.payload, { source: "draft.approval_reminded payload" });
  const { subject, mailbox } = await aboutThread(context, payload);
  return {
    kind: "draft_approval_reminder",
    audience: { kind: "people", userIds: [payload.approverId ?? mailbox.ownerId] },
    data: {
      title: "A reply is waiting for your approval",
      message: `The reply to ${quoted(subject)} is still waiting.`,
      link: linkTo(payload.threadId),
    },
  };
}

export async function approvalEscalated(
  event: EventEnvelope,
  context: HandlerContext,
): Promise<Notification> {
  const payload = parseWith(waiting, event.payload, { source: "draft.approval_escalated payload" });
  const mailbox = await mailboxFacts(context.repository, payload.mailboxId);
  const where = mailbox.address === null ? "a mailbox" : mailbox.address;
  return {
    kind: "draft_approval_escalated",
    audience: { kind: "admins" },
    data: {
      title: "A reply has waited too long for approval",
      message: `A reply in ${where} has waited more than ${String(APPROVAL_ESCALATE_HOURS)} hours for approval.`,
      link: APP_ROUTES.inbox,
    },
  };
}

const followUp = z.object({ ...thread, dueOn: z.iso.date() });

/** Today is the day to write again after a not-now reply (CR-139, CR-191): its mailbox's owner is told. */
export async function followUpDue(
  event: EventEnvelope,
  context: HandlerContext,
): Promise<Notification> {
  const payload = parseWith(followUp, event.payload, { source: "follow_up.due payload" });
  const { subject, mailbox } = await aboutThread(context, payload);
  return {
    kind: "follow_up_due",
    audience:
      mailbox.ownerId === null
        ? { kind: "admins" }
        : { kind: "people", userIds: [mailbox.ownerId] },
    data: {
      title: "Time to follow up",
      message: `${quoted(subject)} answered "not now". Today is the day to write again.`,
      link: linkTo(payload.threadId),
    },
  };
}

const late = z.object({ taskId: idSchema("tsk"), threadId: idSchema("thr").nullable() });

/** Whether the mailbox's owner was told of other late work a short while before. */
async function toldLately(
  { repository }: HandlerContext,
  taskId: string,
  mailboxId: string,
): Promise<boolean> {
  const ofMailbox = and(eq(taskHistory.kind, "late"), eq(taskHistory.mailboxId, mailboxId));
  const [line] = await repository.select(taskHistory, {
    where: and(ofMailbox, eq(taskHistory.taskId, taskId)),
    limit: 1,
  });
  if (line === undefined) return false;
  const others = await repository.select(taskHistory, {
    where: and(
      ofMailbox,
      ne(taskHistory.taskId, taskId),
      gt(taskHistory.createdAt, line.createdAt - TASK_LATE_AGAIN_HOURS * MS_PER_HOUR),
      lte(taskHistory.createdAt, line.createdAt),
    ),
    orderBy: [asc(taskHistory.createdAt), asc(taskHistory.taskId)],
    limit: 1,
  });
  // Of those that got late together, the first one speaks.
  return others.some((row) => row.createdAt < line.createdAt || row.taskId < taskId);
}

/** A reply waits longer than it should for an agent (CR-185): its mailbox's owner starts one, or does it. */
export async function workLate(
  event: EventEnvelope,
  context: HandlerContext,
): Promise<Notification | null> {
  const { taskId } = parseWith(late, event.payload, { source: "task.late payload" });
  const [task] = await context.repository.select(tasks, {
    where: eq(tasks.id, taskId),
    limit: 1,
  });
  // Done, or taken, since.
  const undone = task?.status === "open" || task?.blockedReason === "waits_for_task";
  if (task === undefined || !undone || task.mailboxId === null) return null;
  if (await toldLately(context, task.id, task.mailboxId)) return null;
  const mailbox = await mailboxFacts(context.repository, task.mailboxId);
  return {
    kind: "tasks_late",
    audience: { kind: "people", userIds: [mailbox.ownerId] },
    data: {
      title: "A reply waits for your agent",
      message: `No agent has done this in time: ${task.title}. Start your agent, or do it yourself.`,
      link: `${APP_ROUTES.tasks}?task=${taskId}`,
    },
  };
}

const unattended = z.object({ count: z.number() });

/** Work waits and no agent is running (CR-186): the admins connect or start one. */
export function workUnattended(event: EventEnvelope): Notification {
  const { count } = parseWith(unattended, event.payload, { source: "tasks.unattended payload" });
  const waits = count === 1 ? "1 task waits" : `${String(count)} tasks wait`;
  return {
    kind: "tasks_late",
    audience: { kind: "admins" },
    data: {
      title: "No agent is working",
      message: `${waits}, and no agent has asked for work in ${String(TASK_UNATTENDED_HOURS)} hours. Start your agent, or connect one.`,
      link: APP_ROUTES.tasks,
    },
  };
}
