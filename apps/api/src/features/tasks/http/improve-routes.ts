/** Improving task types (CR-185), under `/v1/task-types`: how each version does, and asking an agent for a change. */
import { createRoute } from "@hono/zod-openapi";
import { OFFERS_UPDATE, RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { defineRoute, type ApiRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { askNow } from "../improve/ask.ts";
import { versionsOf } from "../improve/versions.ts";
import { requestOf } from "./context.ts";
import { versionPageSchema } from "./improve-schemas.ts";
import { TAGS } from "./parts.ts";
import { createdTaskSchema } from "./schemas.ts";
import { typeParamsSchema } from "./type-schemas.ts";
import { taskViews } from "./views.ts";

const noType = errorResponse("No such type (`task_type.not_found`).");

const versionsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{typeId}/versions",
    operationId: "listTaskTypeVersions",
    tags: TAGS,
    summary: "List a task type's versions with how their tasks turned out",
    description:
      "The newest TASK_TYPE_VERSIONS_SHOWN versions, newest first, with the tasks that ended in the last TASK_RESULTS_DAYS days. To go back to one, change the type to its content.",
    request: { params: typeParamsSchema },
    responses: {
      200: jsonResponse("The versions.", versionPageSchema),
      ...signInRefusals(RESOURCES_READ),
      404: noType,
    },
  }),
  handler: async (c) => {
    const { context } = await requestOf(c);
    const items = await versionsOf(context, c.req.valid("param").typeId);
    return c.json({ items, next: null }, 200);
  },
});

const improveRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/{typeId}/improve",
    operationId: "improveTaskType",
    tags: TAGS,
    summary: "Ask an agent to suggest a change to a task type",
    description:
      "Adds a task to look at what people changed, turned down or sent back, and to suggest one change. A person accepts it or not. The product asks by itself after every TASK_IMPROVE_AFTER finished tasks when enough of them teach something. While one is unfinished, asking again answers that one.",
    request: { params: typeParamsSchema },
    responses: {
      200: jsonResponse("The task that is there already.", createdTaskSchema),
      201: jsonResponse("The task.", createdTaskSchema),
      ...signInRefusals(OFFERS_UPDATE),
      404: noType,
      422: errorResponse(
        "Nothing to learn from yet, or improving types is switched off (`task_type.nothing_to_learn`, `task_type.switched_off`).",
      ),
    },
  }),
  handler: async (c) => {
    const { context, viewer } = await requestOf(c);
    const { task, existing } = await askNow(context, viewer, c.req.valid("param").typeId);
    const [view] = await taskViews(context, [task]);
    if (view === undefined) throw new Error("a task has a view");
    return c.json({ task: view, existing }, existing ? 200 : 201);
  },
});

export const improveRoutes: readonly ApiRoute[] = [versionsRoute, improveRoute];
