/**
 * The workspace's companies (F-036 screens: Companies): a page of them,
 * newest first, each with how many people are known there, and one with
 * its people. Companies are the workspace's, seen by every member who
 * holds `resources.read`.
 */
import { SEARCH_QUERY_MAX_CHARACTERS } from "@ce/core/constants";
import { COMPANY_STAGES } from "@ce/core/places";
import { createRoute, z } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { currentMeeting } from "../../bookings/read.ts";
import { companyPage, companyWithPeople } from "../companies.ts";
import { importsOf, RESOURCES_READ } from "./context.ts";
import {
  companyPageSchema,
  companyParamsSchema,
  companySchema,
  pageQuerySchema,
} from "./schemas.ts";
import { companySummary, companyView } from "./views.ts";
import { archivedQuery, wantsArchived } from "../../archiving/query.ts";
import {
  ownSignalsOf,
  signalFilterFrom,
  signalQuery,
  withOwnVersions,
} from "../../site-signals/index.ts";

const TAGS = ["companies"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});

/** `?q=`: only companies whose name or domain holds these words (CR-176). */
const searchQuery = {
  q: z.string().trim().min(1).max(SEARCH_QUERY_MAX_CHARACTERS).optional().openapi({
    description: "Only companies whose name or domain contains this, in any case.",
    example: "copperleaf",
  }),
};

/** `?stage=`: only companies at this stage (CR-204). */
const stageQuery = {
  stage: z.enum(COMPANY_STAGES).optional().openapi({
    description: "Only companies at this stage, such as `researching` or `not_a_fit`.",
  }),
};

export const listCompaniesRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listCompanies",
    tags: TAGS,
    summary: "The workspace's companies, newest first, optionally by site signal",
    request: {
      query: pageQuerySchema
        .extend(archivedQuery)
        .extend(signalQuery)
        .extend(searchQuery)
        .extend(stageQuery),
    },
    responses: {
      200: json("A page of companies, with the number of people known at each.", companyPageSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      422: errorResponse(
        "The own signal named is not in use in this workspace (`site_signal.unknown`).",
      ),
    },
  }),
  handler: async (c) => {
    const { member, db } = await importsOf(c);
    const query = c.req.valid("query");
    const repository = db.forWorkspace(member.workspaceId);
    const filter = await withOwnVersions(repository, signalFilterFrom(query));
    const page = await companyPage(
      repository,
      query.before ?? null,
      wantsArchived(query),
      filter,
      query.q,
      query.stage,
    );
    const own = await ownSignalsOf(repository);
    const items = page.items.map((row) => companySummary(row, own));
    return c.json({ items, next: page.next }, 200);
  },
});

export const getCompanyRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}",
    operationId: "getCompany",
    tags: TAGS,
    summary: "One company and the people known there",
    request: { params: companyParamsSchema },
    responses: {
      200: json("The company and its people.", companySchema),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      404: errorResponse("No such company in this workspace (`company.not_found`)."),
    },
  }),
  handler: async (c) => {
    const { member, db } = await importsOf(c);
    const repository = db.forWorkspace(member.workspaceId);
    const { id } = c.req.valid("param");
    const [{ company, people, signals }, meeting, own] = await Promise.all([
      companyWithPeople(repository, id),
      currentMeeting(repository, id),
      ownSignalsOf(repository),
    ]);
    return c.json(companyView(company, people, signals, meeting, own), 200);
  },
});
