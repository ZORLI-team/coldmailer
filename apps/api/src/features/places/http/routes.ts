/** Everyone and where they stand, at `/v1/places` (CR-204); `resources.read`. */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { sequencesOf } from "../../sequences/http/context.ts";
import { placeCounts } from "../counts.ts";
import { peoplePage } from "../people.ts";
import { peoplePageSchema, peopleQuerySchema, placeCountsSchema } from "./schemas.ts";

const RESOURCES_READ = "resources.read";
const refusals = {
  401: errorResponse("Not signed in."),
  403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
};

export const listPeopleRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listPeople",
    tags: ["contacts"],
    summary: "Everyone the workspace knows, newest first, with where each stands and why",
    description:
      "Each person is at exactly one stage, from `not_started` to `finished`, `stopped` or `left_out`.",
    request: { query: peopleQuerySchema },
    responses: {
      200: {
        description: "A page of people.",
        content: { "application/json": { schema: peoplePageSchema } },
      },
      ...refusals,
    },
  }),
  handler: async (c) => {
    const { runtime, workspaceId, userId } = await sequencesOf(c);
    const { q, ...query } = c.req.valid("query");
    const member = { workspaceId, userId };
    return c.json(await peoplePage(runtime, member, { ...query, search: q }), 200);
  },
});

export const countPlacesRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/counts",
    operationId: "countPlaces",
    tags: ["contacts"],
    summary: "How many people and companies are at each stage",
    responses: {
      200: {
        description: "Every stage with its count; together they are everybody.",
        content: { "application/json": { schema: placeCountsSchema } },
      },
      ...refusals,
    },
  }),
  handler: async (c) => {
    const { runtime, workspaceId } = await sequencesOf(c);
    return c.json(await placeCounts(runtime.db.forWorkspace(workspaceId)), 200);
  },
});
