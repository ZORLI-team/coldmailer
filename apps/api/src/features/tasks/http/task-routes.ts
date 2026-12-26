/** Tasks for people and the app (CR-185), under `/v1/tasks`: list, add, read, edit and decide. */
import { createRoute } from "@hono/zod-openapi";
import { AppError } from "@ce/core/errors";
import { DRAFTS_APPROVE, OFFERS_UPDATE, RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, jsonBody, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { defineRoute, type ApiRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { findTask } from "../change.ts";
import type { TaskContext, TaskRow } from "../context.ts";
import { createTask } from "../create.ts";
import { decideTask, editTask, finishByPerson } from "../decide.ts";
import { TASK_ERRORS } from "../errors.ts";
import { countTasks, listTasks, readOf } from "../list.ts";
import { requestOf, rightsOf } from "./context.ts";
import { decisionSchema, finishSchema } from "./decision-schemas.ts";
import { invalid, noTask, TAGS, taskChanged } from "./parts.ts";
import {
  createdTaskSchema,
  createTaskSchema,
  editTaskSchema,
  listQuerySchema,
  summarySchema,
  taskDetailSchema,
  taskPageSchema,
  taskParamsSchema,
  taskSchema,
  TASK_FIELDS,
} from "./schemas.ts";
import { taskDetail, taskViews } from "./views.ts";

async function viewOf(context: TaskContext, task: TaskRow) {
  const [view] = await taskViews(context, [task]);
  if (view === undefined) throw new AppError(TASK_ERRORS.notFound);
  return view;
}

const listRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listTasks",
    tags: TAGS,
    summary: "List tasks: what needs you, is in progress, waits or is done",
    description:
      "Waiting tasks come in the order they are given out, the others newest first. A task that uses a mailbox's mail is listed only for people who may read that mailbox.",
    request: { query: listQuerySchema },
    responses: {
      200: jsonResponse("One page.", taskPageSchema),
      400: invalid,
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { context, viewer } = await requestOf(c);
    const query = c.req.valid("query");
    const read = readOf(query.group, query, TASK_FIELDS);
    const { rows, ...next } = await listTasks(context, viewer, query, read);
    const items = await taskViews(context, rows, read);
    return c.json({ items: read.trim(items), ...next }, 200);
  },
});

const summaryRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/summary",
    operationId: "countTasks",
    tags: TAGS,
    summary: "Count the tasks in each group",
    responses: {
      200: jsonResponse("The counts.", summarySchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { context, viewer } = await requestOf(c);
    const counts = await countTasks(context, viewer);
    return c.json(
      {
        needsYou: counts.needs_you,
        inProgress: counts.in_progress,
        waiting: counts.waiting,
        done: counts.done,
      },
      200,
    );
  },
});

const createTaskRoute = defineRoute({
  idempotent: true,
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "createTask",
    tags: TAGS,
    summary: "Add a task for the agents",
    description:
      "The same type, subject and cause are listed once: asking again answers the unfinished task, or a result of the last TASK_RESULT_REUSE_DAYS days.",
    request: { body: jsonBody(createTaskSchema) },
    responses: {
      200: jsonResponse("The same work was there already.", createdTaskSchema),
      201: jsonResponse("The task.", createdTaskSchema),
      400: invalid,
      ...signInRefusals(OFFERS_UPDATE),
      404: errorResponse("No such task type (`task_type.not_found`)."),
      409: errorResponse("The type is switched off (`task_type.switched_off`)."),
      422: errorResponse(
        "The company, person, conversation or awaited task is not one you can see (`task.subject_unknown`), too many tasks wait in a row (`task.chain_too_long`), or they use mail of different mailboxes (`task.waits_for_other_mail`).",
      ),
    },
  }),
  handler: async (c) => {
    const { context, viewer, byAgent } = await requestOf(c);
    const { task, existing } = await createTask(context, viewer, c.req.valid("json"), {
      by: byAgent ? "agent" : "person",
    });
    return c.json({ task: await viewOf(context, task), existing }, existing ? 200 : 201);
  },
});

const readRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{taskId}",
    operationId: "getTask",
    tags: TAGS,
    summary: "Read a task: its details, its result so far and its history",
    request: { params: taskParamsSchema },
    responses: {
      200: jsonResponse("The task.", taskDetailSchema),
      400: invalid,
      ...signInRefusals(RESOURCES_READ),
      404: noTask,
    },
  }),
  handler: async (c) => {
    const { context, viewer } = await requestOf(c);
    const task = await findTask(context, c.req.valid("param").taskId, viewer);
    if (task === null) throw new AppError(TASK_ERRORS.notFound);
    return c.json(await taskDetail(context, viewer, task), 200);
  },
});

const editRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "patch",
    path: "/{taskId}",
    operationId: "editTask",
    tags: TAGS,
    summary: "Change what an unfinished task says, its priority or its due time",
    description: "`top` puts it before every other task. A priority you set stays as you set it.",
    request: { params: taskParamsSchema, body: jsonBody(editTaskSchema) },
    responses: {
      200: jsonResponse("The task.", taskSchema),
      400: invalid,
      ...signInRefusals(OFFERS_UPDATE),
      404: noTask,
      409: taskChanged,
    },
  }),
  handler: async (c) => {
    const { context, viewer } = await requestOf(c);
    const { taskId } = c.req.valid("param");
    const task = await editTask(context, viewer, taskId, c.req.valid("json"));
    return c.json(await viewOf(context, task), 200);
  },
});

const decideRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{taskId}/decision",
    operationId: "decideTask",
    tags: TAGS,
    summary: "Decide on a task: approve, ask for changes, reject, try again, take over or cancel",
    description:
      "`approve`, `ask_changes` and `reject` are for a result that waits for you; `try_again` for a task that stopped, with your answer in `note`; `do_it_myself`, `take_back` and `cancel` for one that is not finished; `reopen` for one that is.",
    request: { params: taskParamsSchema, body: jsonBody(decisionSchema) },
    responses: {
      200: jsonResponse("The task.", taskSchema),
      400: invalid,
      ...signInRefusals(DRAFTS_APPROVE),
      404: noTask,
      409: taskChanged,
      422: errorResponse(
        "Say what to change, or why; or the guide has no room for the note (`task.note_required`, `task_type.guide_full`).",
      ),
    },
  }),
  handler: async (c) => {
    const { context, viewer } = await requestOf(c);
    const { taskId } = c.req.valid("param");
    const task = await decideTask(context, viewer, rightsOf(c), taskId, c.req.valid("json"));
    return c.json(await viewOf(context, task), 200);
  },
});

const finishRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{taskId}/finish",
    operationId: "finishTask",
    tags: TAGS,
    summary: "Finish a task yourself with your own result",
    description:
      "Fields an agent already filled in need not be sent. Your own answers need no source.",
    request: { params: taskParamsSchema, body: jsonBody(finishSchema) },
    responses: {
      200: jsonResponse("The task.", taskSchema),
      400: invalid,
      ...signInRefusals(DRAFTS_APPROVE),
      404: noTask,
      409: taskChanged,
      422: errorResponse("Some fields need fixing (`task.result_needs_fixing`)."),
    },
  }),
  handler: async (c) => {
    const { context, viewer } = await requestOf(c);
    const { taskId } = c.req.valid("param");
    const task = await finishByPerson(context, viewer, rightsOf(c), taskId, c.req.valid("json"));
    return c.json(await viewOf(context, task), 200);
  },
});

export const personRoutes: readonly ApiRoute[] = [
  listRoute,
  summaryRoute,
  createTaskRoute,
  readRoute,
  editRoute,
  decideRoute,
  finishRoute,
];
