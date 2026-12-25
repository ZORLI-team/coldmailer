/** What a task waits for, in requests and answers (CR-185). */
import { TASK_CHAIN_MAX, TASK_WAIT_MAX_DAYS, TASK_WAITS_FOR_MAX } from "@ce/core/constants";
import { TASK_IF_AWAITED_FAILS, TASK_STATUSES } from "@ce/core/tasks";
import { MS_PER_DAY, MS_PER_MINUTE } from "@ce/core/time";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";

const taskId = z.string().regex(idPattern("tsk"));

export const waitsForSchema = z
  .strictObject({
    taskIds: z.array(taskId).min(1).max(TASK_WAITS_FOR_MAX),
    ifItFails: z.enum(TASK_IF_AWAITED_FAILS).default("ask_person").openapi({
      description: "What to do when one of them is rejected or cancelled.",
    }),
    goOnAfterMinutes: z
      .number()
      .int()
      .positive()
      .max((TASK_WAIT_MAX_DAYS * MS_PER_DAY) / MS_PER_MINUTE)
      .optional()
      .openapi({
        description:
          "Go on without their results after this long. Left out, it waits as long as it takes.",
      }),
  })
  .openapi("TaskWaitsFor", {
    description: `Tasks that must be done first. The agent that takes this one gets their results. At most ${String(TASK_CHAIN_MAX)} tasks may wait for each other in a row.`,
  });

/** Another task, as much as a row needs to name it and link to it. */
export const otherTaskSchema = z
  .object({ id: z.string(), title: z.string(), status: z.enum(TASK_STATUSES) })
  .openapi("LinkedTask");
