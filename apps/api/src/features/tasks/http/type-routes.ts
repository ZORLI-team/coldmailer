/** Task types (CR-185), under `/v1/task-types`: the kinds of work agents do, as data a workspace changes. */
import { itemsOf } from "../../../http/lists/index.ts";
import { createRoute } from "@hono/zod-openapi";
import { OFFERS_UPDATE, RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, jsonBody, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { defineRoute, type ApiRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { changeType } from "../types/change.ts";
import { createType, typesOf, type TypeContext } from "../types/store.ts";
import { requestOf, type TaskRequest } from "./context.ts";
import { invalid, TAGS } from "./parts.ts";
import {
  changeTypeSchema,
  createTypeSchema,
  typePageSchema,
  typeParamsSchema,
  typeSchema,
} from "./type-schemas.ts";
import { typeView } from "./views.ts";

export const typesContext = ({ context, viewer }: TaskRequest): TypeContext => ({
  db: context.runtime.db,
  repository: context.repository,
  actor: viewer.userId,
  now: context.runtime.now,
});

const listTypesRoute = defineRoute({
  chooses: itemsOf(typePageSchema),
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listTaskTypes",
    tags: TAGS,
    summary: "List the task types: what each asks for, returns and needs",
    responses: {
      200: jsonResponse("The types, switched off ones too, oldest first.", typePageSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const types = await typesOf(typesContext(await requestOf(c)));
    return c.json({ items: types.map(typeView), next: null }, 200);
  },
});

const createTypeRoute = defineRoute({
  idempotent: true,
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "createTaskType",
    tags: TAGS,
    summary: "Add a task type: its guide, its fields and its rules",
    description:
      "The guide tells an agent how to do the work. A person always approves what a prospect will see, whatever `approval` says.",
    request: { body: jsonBody(createTypeSchema) },
    responses: {
      201: jsonResponse("The type.", typeSchema),
      400: invalid,
      ...signInRefusals(OFFERS_UPDATE),
      409: errorResponse("Another type has this name (`task_type.name_taken`)."),
      422: errorResponse("TASK_TYPES_MAX reached (`task_type.too_many`)."),
    },
  }),
  handler: async (c) => {
    const type = await createType(typesContext(await requestOf(c)), c.req.valid("json"));
    return c.json(typeView(type), 201);
  },
});

const changeTypeRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "patch",
    path: "/{typeId}",
    operationId: "changeTaskType",
    tags: TAGS,
    summary: "Change a task type, or switch it on or off",
    description:
      "A change makes the next version. Open tasks nobody has worked on follow it; a task in progress is finished by the version it was taken with.",
    request: { params: typeParamsSchema, body: jsonBody(changeTypeSchema) },
    responses: {
      200: jsonResponse("The type.", typeSchema),
      400: invalid,
      ...signInRefusals(OFFERS_UPDATE),
      404: errorResponse("No such type (`task_type.not_found`)."),
      409: errorResponse(
        "It changed since you loaded it, or its new name is taken (`task_type.changed`, `task_type.name_taken`).",
      ),
    },
  }),
  handler: async (c) => {
    const { version, on, ...content } = c.req.valid("json");
    const type = await changeType(typesContext(await requestOf(c)), c.req.valid("param").typeId, {
      version,
      on,
      content,
    });
    return c.json(typeView(type), 200);
  },
});

export const taskTypeRoutes: readonly ApiRoute[] = [
  listTypesRoute,
  createTypeRoute,
  changeTypeRoute,
];
