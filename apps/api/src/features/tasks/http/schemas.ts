/** Request and answer schemas people and the app use for tasks (CR-185). */
import { tasks } from "@ce/db";
import {
  TASK_DETAILS_MAX_CHARACTERS,
  TASK_FIELDS_MAX,
  TASK_LABEL_MAX_CHARACTERS,
  TASK_NOTE_MAX_CHARACTERS,
} from "@ce/core/constants";
import {
  TASK_BLOCK_REASONS,
  TASK_FIELD_KINDS,
  TASK_HISTORY_KINDS,
  TASK_PRIORITIES,
  TASK_STATUSES,
  taskFieldSchema,
  taskFormSchema,
  taskToolsSchema,
} from "@ce/core/tasks";
import { ULID_PATTERN, type IdPrefix } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { suggestionSchema } from "./suggestion-schema.ts";
import { otherTaskSchema, waitsForSchema } from "./link-schemas.ts";
import { sentValueSchema, valueSchema } from "./value-schemas.ts";
import { TASKS, TASK_GROUPS } from "../list.ts";
import { PAUSE_SCOPES } from "../pause.ts";
import { listAnswer, pagingQuery, itemFields } from "../../../http/lists/index.ts";

export const idOf = (prefix: IdPrefix) =>
  z.string().regex(new RegExp(`^${prefix}_${ULID_PATTERN}$`));

export const label = z.string().trim().min(1).max(TASK_LABEL_MAX_CHARACTERS);
export const note = z.string().trim().max(TASK_NOTE_MAX_CHARACTERS);
export const version = z.number().int().positive().openapi({
  description: "The version you loaded; a change that came between is refused (`task.changed`).",
});

export const taskParamsSchema = z.object({ taskId: idOf("tsk") });

export const answerInputSchema = z
  .strictObject({
    name: z.string().max(TASK_LABEL_MAX_CHARACTERS).openapi({ description: "The field's name." }),
    value: sentValueSchema.nullable().optional(),
    source_url: z
      .string()
      .optional()
      .openapi({ description: "The https:// address of the page the answer is from." }),
    quote: z.string().optional().openapi({ description: "Words copied exactly from that page." }),
    not_found: z
      .boolean()
      .optional()
      .openapi({ description: "It was looked for and is not to be found." }),
  })
  .openapi("TaskAnswerInput");
export const answerInputs = z.array(answerInputSchema).max(TASK_FIELDS_MAX);

export const createTaskSchema = z
  .strictObject({
    type: z.string().min(1).openapi({
      description: "A task type's id, or the key of a starter type, such as `look_something_up`.",
    }),
    title: label,
    details: z.string().trim().max(TASK_DETAILS_MAX_CHARACTERS).default("").openapi({
      description: "What to do and what to know. The agent that takes the task reads it.",
    }),
    fields: z.optional(taskFormSchema).openapi({
      description: "The fields to return, in place of the type's own.",
    }),
    tools: z.optional(taskToolsSchema).openapi({
      description: "Tools it needs beside its type's; only an agent that has them is given it.",
    }),
    companyId: idOf("co").optional(),
    contactId: idOf("ct").optional(),
    threadId: idOf("thr").optional(),
    cause: label.optional().openapi({
      description:
        "What the task exists for, such as the message that asked for it. The same type, subject and cause are listed once.",
    }),
    priority: z.enum(TASK_PRIORITIES).optional(),
    dueAt: z.number().int().positive().optional(),
    forProspect: z.boolean().optional().openapi({
      description: "Whether a prospect will see the result; then a person always approves it.",
    }),
    waitsFor: waitsForSchema.optional(),
    suggest: z.boolean().optional().openapi({
      description: "Only propose it: a person says yes before it starts.",
    }),
    again: z.boolean().optional().openapi({
      description: "Do the work again although a recent result exists.",
    }),
  })
  .openapi("CreateTask");

export const editTaskSchema = z
  .strictObject({
    version,
    title: label.optional(),
    details: z.string().trim().max(TASK_DETAILS_MAX_CHARACTERS).optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    dueAt: z.number().int().positive().nullable().optional(),
  })
  .openapi("EditTask");

const answerSchema = z
  .object({
    value: valueSchema.nullable(),
    sourceUrl: z.string().nullable(),
    quote: z.string().nullable(),
    checked: z.boolean().nullable().openapi({
      description:
        "Whether the quote was found on its page, or the link opened; false when the page could not be read, null when there was nothing to check.",
    }),
  })
  .openapi("TaskAnswer");
export const answersSchema = z.record(z.string(), answerSchema);

const personOrAgent = {
  agent: z.object({ id: z.string(), name: z.string() }).nullable(),
  userId: z.string().nullable(),
};

export const taskSchema = z
  .object({
    id: z.string(),
    type: z.object({ id: z.string(), name: z.string(), version: z.number().int() }),
    title: z.string(),
    status: z.enum(TASK_STATUSES),
    group: z.enum(TASK_GROUPS),
    blockedReason: z.enum(TASK_BLOCK_REASONS).nullable(),
    priority: z.enum(TASK_PRIORITIES),
    dueAt: z.number().int().nullable(),
    companyId: z.string().nullable(),
    contactId: z.string().nullable(),
    threadId: z.string().nullable(),
    tools: z.array(z.string()),
    needsApproval: z.boolean(),
    forProspect: z.boolean(),
    /** The agent that has it, or handed in its result; the person doing it themselves. */
    ...personOrAgent,
    waitsFor: z.array(otherTaskSchema).openapi({
      description: "The tasks it waits for or waited for, whose results it gets.",
    }),
    heldUntil: z.number().int().nullable(),
    retryAt: z.number().int().nullable().openapi({
      description:
        "When a task that waits for a website or service is tried again, or one that waits for other tasks goes on without them.",
    }),
    attempt: z.number().int(),
    failures: z.number().int(),
    skipped: z.string().nullable().openapi({
      description:
        "Why the agent wrote no first email, for a person it found no reason to write to.",
    }),
    agentNote: z.string().nullable(),
    version: z.number().int(),
    createdBy: z.string(),
    createdByAgent: z.boolean(),
    createdAt: z.number().int(),
    updatedAt: z.number().int(),
    finishedAt: z.number().int().nullable(),
  })
  .openapi("Task");

const historySchema = z
  .object({
    version: z.number().int(),
    kind: z.enum(TASK_HISTORY_KINDS),
    attempt: z.number().int(),
    ...personOrAgent,
    note: z.string().nullable(),
    failed: z.boolean(),
    answers: answersSchema.nullable(),
    data: z.record(z.string(), z.union([z.string(), z.number(), z.array(z.string())])).nullable(),
    at: z.number().int(),
  })
  .openapi("TaskHistoryLine");

export const taskDetailSchema = taskSchema
  .extend({
    details: z.string(),
    guide: z.string(),
    fields: z.array(taskFieldSchema.extend({ kind: z.enum(TASK_FIELD_KINDS) })),
    answers: answersSchema,
    personNote: z.string().nullable(),
    rule: z.object({ id: z.string(), name: z.string() }).nullable().openapi({
      description: "The rule that added it.",
    }),
    neededBy: z.array(otherTaskSchema).openapi({
      description: "The tasks that wait or waited for this one.",
    }),
    suggestion: suggestionSchema.nullable(),
    history: z.array(historySchema),
  })
  .openapi("TaskDetail");

export const taskPageSchema = listAnswer("TaskPage", taskSchema, z.number().int());

export const TASK_FIELDS = itemFields(taskSchema, {
  table: tasks,
  columns: {
    type: ["typeId", "typeVersion"],
    group: ["status", "needsPerson"],
    agent: ["agentId", "lastAgentId", "status"],
    userId: ["personId"],
    skipped: ["status", "contactId", "answers"],
    waitsFor: [],
    heldUntil: ["status", "wakeAt"],
    retryAt: ["status", "wakeAt"],
  },
});
export const listQuerySchema = z.object({
  group: z.enum(TASK_GROUPS).default("needs_you"),
  typeId: idOf("tty").optional(),
  companyId: idOf("co").optional(),
  contactId: idOf("ct").optional(),
  threadId: idOf("thr").optional(),
  ...pagingQuery(TASKS),
  ...TASK_FIELDS.query,
});

export const createdTaskSchema = z
  .object({
    task: taskSchema,
    existing: z.boolean().openapi({
      description:
        "True when the same work was there already, unfinished or done lately; nothing was added.",
    }),
  })
  .openapi("CreatedTask");

export const summarySchema = z
  .object({
    needsYou: z.number().int(),
    inProgress: z.number().int(),
    waiting: z.number().int(),
    done: z.number().int(),
  })
  .openapi("TaskSummary");

export const pauseSchema = z
  .strictObject({
    scope: z.enum(PAUSE_SCOPES),
    id: z.string().min(1).optional().openapi({
      description:
        "The user, type or agent to pause. Leave it out for the workspace, and for your own agents.",
    }),
    paused: z.boolean(),
  })
  .openapi("TaskPause");

export const agentParamsSchema = z.object({ agentId: idOf("wrk") });
export const agentLimitSchema = z
  .strictObject({
    typeIds: z.array(idOf("tty")).min(1).nullable().openapi({
      description: "The only types of task it is given; null for all.",
    }),
  })
  .openapi("TaskAgentLimit");

const agentSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    userId: z.string(),
    tools: z.array(z.string()),
    typeIds: z.array(z.string()).nullable(),
    state: z.enum(["working", "idle", "paused"]),
    pausedAt: z.number().int().nullable(),
    /** Who paused it; null when the product did, after too many failures. */
    pausedBy: z.string().nullable(),
    lastSeenAt: z.number().int(),
    scheduled: z.boolean().openapi({ description: "Whether its app's schedule started it." }),
    tasks: z.array(
      z.object({ id: z.string(), title: z.string(), takenAt: z.number().int().nullable() }),
    ),
    doneToday: z.number().int(),
    sentBackToday: z.number().int(),
  })
  .openapi("TaskAgent");

export const agentsSchema = z
  .object({
    items: z.array(agentSchema),
    pauses: z.object({
      workspace: z.boolean(),
      types: z.array(z.string()),
      people: z.array(z.string()),
    }),
    connected: z.boolean().openapi({
      description: "Whether an agent ever asked for work in this workspace.",
    }),
    waiting: z.number().int().openapi({
      description:
        "Tasks an agent could take now while none is running; 0 while one is. Nobody else does them.",
    }),
    lastScheduledAt: z.number().int().nullable().openapi({
      description: "When a run that a schedule started was last here; null when none was.",
    }),
  })
  .openapi("TaskAgents");
export const pausesSchema = agentsSchema.shape.pauses.openapi("TaskPauses");
