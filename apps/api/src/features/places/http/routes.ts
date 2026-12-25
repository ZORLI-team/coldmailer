/** Everyone and where they stand, at `/v1/places` (CR-204); `resources.read`. */
import { createRoute } from "@hono/zod-openapi";
import { RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { sequencesOf } from "../../sequences/http/context.ts";
import { placeCounts } from "../counts.ts";
import { PEOPLE } from "../people-page.ts";
import { peoplePage } from "../people.ts";
import {
  peoplePageSchema,
  peopleQuerySchema,
  placeCountsSchema,
  PEOPLE_FIELDS,
} from "./schemas.ts";
import { listRead } from "../../../http/lists/index.ts";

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
      200: jsonResponse("A page of people.", peoplePageSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { runtime, workspaceId, userId } = await sequencesOf(c);
    const query = c.req.valid("query");
    const { stage, companyId, q: search } = query;
    const member = { workspaceId, userId };
    const stages = typeof stage === "string" ? [stage] : stage;
    const read = listRead(PEOPLE, query, PEOPLE_FIELDS);
    return c.json(await peoplePage(runtime, member, { stages, companyId, search }, read), 200);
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
      200: jsonResponse(
        "Every stage with its count; together they are everybody.",
        placeCountsSchema,
      ),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { runtime, workspaceId } = await sequencesOf(c);
    return c.json(await placeCounts(runtime.db.forWorkspace(workspaceId)), 200);
  },
});
