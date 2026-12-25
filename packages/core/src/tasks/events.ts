/**
 * Task events (CR-185), spread into the catalog through
 * `notification-catalog.ts` (`catalog.ts` is at its line limit): what the
 * rest of the product reacts to. Everything else that happens to a task is only in
 * its own history. Ids and codes, never what a task says. Subject:
 * `task:<id>`. Topic: `research`.
 */
import { z } from "zod";
import { defineEvent } from "../events/define.ts";
import { idSchema } from "../ids/index.ts";
import { TASK_BLOCK_REASONS } from "./kinds.ts";

const task = {
  taskId: idSchema("tsk"),
  typeId: idSchema("tty"),
  companyId: idSchema("co").nullable(),
  contactId: idSchema("ct").nullable(),
  threadId: idSchema("thr").nullable(),
};
const topic = { topic: "research" } as const;

export const TASK_EVENTS = Object.freeze({
  taskCreated: defineEvent("task.created", 1, z.strictObject(task), topic),
  /** The result is accepted, and approved where it needs it. */
  taskFinished: defineEvent("task.finished", 1, z.strictObject(task), topic),
  /** A person rejected the result. */
  taskFailed: defineEvent("task.failed", 1, z.strictObject(task), topic),
  taskCancelled: defineEvent("task.cancelled", 1, z.strictObject(task), topic),
  /** Work on a reply is not done in time, and the mailbox's owner was not told of late work lately. */
  taskLate: defineEvent("task.late", 1, z.strictObject(task), topic),
  /** Work waits and no agent asked for any in TASK_UNATTENDED_HOURS (CR-186). Subject: `workspace:<id>`. */
  tasksUnattended: defineEvent(
    "tasks.unattended",
    1,
    z.strictObject({ count: z.number().int().positive() }),
    topic,
  ),
  /** It cannot go on now; `needsPerson` says whether it waits for one. */
  taskBlocked: defineEvent(
    "task.blocked",
    1,
    z.strictObject({ ...task, reason: z.enum(TASK_BLOCK_REASONS), needsPerson: z.boolean() }),
    topic,
  ),
});
