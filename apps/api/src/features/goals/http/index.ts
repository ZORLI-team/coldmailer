/**
 * The goal routes (CR-255), registered under `/v1/goals`. Everyone reads
 * them (`resources.read`); making and changing one needs `offers.update`,
 * as the offers that name it do.
 */
import { OFFERS_UPDATE, RESOURCES_READ } from "@ce/core/permissions";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { itemsOf } from "../../../http/lists/index.ts";
import { defineRoute, type ApiRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { jsonBody, jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { wantsArchived } from "../../archiving/query.ts";
import {
  goalsOf,
  saveGoal,
  setGoalArchived,
  type GoalContext,
  type WorkspaceGoal,
} from "../store.ts";
import {
  goalInputSchema,
  goalPageSchema,
  goalParamsSchema,
  goalSchema,
  goalsQuerySchema,
} from "./schemas.ts";

const TAGS = ["goals"];
const missing = errorResponse("No such goal in this workspace (`goal.not_found`).");

async function contextOf(c: Context<AppEnv>): Promise<GoalContext> {
  const { workspaceId, userId } = await signedInUser(c);
  const { db, now } = createEventRuntime(c.env);
  return { db, workspaceId, actor: userId, now };
}

const view = (goal: WorkspaceGoal) => ({
  ...goal,
  wins: [...goal.wins],
  keeps: [...goal.keeps],
});

const listGoalsRoute = defineRoute({
  chooses: itemsOf(goalPageSchema),
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listGoals",
    tags: TAGS,
    summary: "The goals an offer can have: the ready-made ones and the workspace's own",
    description:
      "Each says what is wanted from people, what to look for, which wins count, how an agent checks them and what to keep. Archived ones only with `?archived=true`.",
    request: { query: goalsQuerySchema },
    responses: {
      200: jsonResponse("The goals, ready-made ones first.", goalPageSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { db, workspaceId } = await contextOf(c);
    const archived = wantsArchived(c.req.valid("query"));
    const items = (await goalsOf(db.forWorkspace(workspaceId))).filter(
      (goal) => (goal.archivedAt !== null) === archived,
    );
    return c.json({ items: items.map(view), next: null }, 200);
  },
});

const saveGoalRoute = defineRoute({
  permission: OFFERS_UPDATE,
  route: createRoute({
    method: "put",
    path: "/{goal}",
    operationId: "saveGoal",
    tags: TAGS,
    summary: "Make a goal, or change the one with this key",
    description:
      "Send every field. A goal can be anything outreach is for, such as `podcast_guest`, `hiring` or `investor`. A change applies to every offer that names the goal, from the next task on.",
    request: { params: goalParamsSchema, body: jsonBody(goalInputSchema) },
    responses: {
      200: jsonResponse("The goal.", goalSchema),
      400: errorResponse("A field is missing or too long, or a key is not lower snake_case."),
      ...signInRefusals(OFFERS_UPDATE),
      422: errorResponse("The workspace has GOALS_MAX of its own (`goal.too_many`)."),
    },
  }),
  handler: async (c) => {
    const context = await contextOf(c);
    const goal = await saveGoal(context, c.req.valid("param").goal, c.req.valid("json"));
    return c.json(view(goal), 200);
  },
});

function archiveRoute(archive: boolean) {
  return defineRoute({
    permission: OFFERS_UPDATE,
    route: createRoute({
      method: "post",
      path: archive ? "/{goal}/archive" : "/{goal}/restore",
      operationId: archive ? "archiveGoal" : "restoreGoal",
      tags: TAGS,
      summary: archive
        ? "Archive a goal: no new offer takes it, and offers that name it keep it"
        : "Restore an archived goal",
      request: { params: goalParamsSchema },
      responses: {
        200: jsonResponse("The goal.", goalSchema),
        ...signInRefusals(OFFERS_UPDATE),
        404: missing,
      },
    }),
    handler: async (c) => {
      const goal = await setGoalArchived(await contextOf(c), c.req.valid("param").goal, archive);
      return c.json(view(goal), 200);
    },
  });
}

export const goalRoutes: readonly ApiRoute[] = [
  listGoalsRoute,
  saveGoalRoute,
  archiveRoute(true),
  archiveRoute(false),
];
