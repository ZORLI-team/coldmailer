/**
 * The workspace's companies (F-036 screens: Companies): a page of them,
 * newest first, each with how many people are known there, and one with
 * its people. Companies are the workspace's, seen by every member who
 * holds `resources.read`.
 */
import { RESOURCES_READ } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { companies } from "@ce/db";
import { createRoute, z } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { attributeFilterOf, attributeQuery } from "../../attributes/index.ts";
import { currentMeeting } from "../../bookings/read.ts";
import { COMPANIES, companyPage, companyWithPeople } from "../companies.ts";
import { freshPlaces } from "../../places/refresh.ts";
import { importsOf } from "./context.ts";
import {
  companyPageSchema,
  companyParamsSchema,
  companySchema,
  COMPANY_FIELDS,
} from "./schemas.ts";
import { companySummary, companyView } from "./views.ts";
import { listQuery, listRead } from "../../../http/lists/index.ts";
import {
  ownSignalsOf,
  signalFilterFrom,
  signalQuery,
  withOwnVersions,
} from "../../site-signals/index.ts";

const TAGS = ["companies"];

export const listCompaniesRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listCompanies",
    tags: TAGS,
    summary: "The workspace's companies, newest first, optionally by site signal or a saved detail",
    request: {
      query: z.object({
        ...listQuery(COMPANIES, COMPANY_FIELDS),
        ...signalQuery,
        ...attributeQuery,
      }),
    },
    responses: {
      200: jsonResponse(
        "A page of companies, with the number of people known at each.",
        companyPageSchema,
      ),
      ...signInRefusals(RESOURCES_READ),
      404: errorResponse("There is no such attribute in this workspace (`attribute.not_found`)."),
      422: errorResponse(
        "The own signal named is not in use in this workspace (`site_signal.unknown`), or the attribute is not a company's or its value does not fit (`attribute.wrong_target`, `attribute.invalid_value`).",
      ),
    },
  }),
  handler: async (c) => {
    const { member, db } = await importsOf(c);
    const query = c.req.valid("query");
    const repository = db.forWorkspace(member.workspaceId);
    const signals = await withOwnVersions(repository, signalFilterFrom(query));
    const saved = await attributeFilterOf(repository, "company", companies, query);
    const read = listRead(COMPANIES, query, COMPANY_FIELDS);
    if (query.stage !== undefined) await freshPlaces(db, member.workspaceId);
    const { rows, ...next } = await companyPage(repository, read, signals, query.q, saved);
    const own = read.wants("ownSignals") ? await ownSignalsOf(repository) : [];
    const items = read.trim(rows.map((row) => companySummary(row, own)));
    return c.json({ items, ...next }, 200);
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
      200: jsonResponse("The company and its people.", companySchema),
      ...signInRefusals(RESOURCES_READ),
      404: errorResponse("No such company in this workspace (`company.not_found`)."),
    },
  }),
  handler: async (c) => {
    const { member, db } = await importsOf(c);
    const repository = db.forWorkspace(member.workspaceId);
    const { id } = c.req.valid("param");
    const [{ company, people, signals, notSaved }, meeting, own] = await Promise.all([
      companyWithPeople(repository, id),
      currentMeeting(repository, id),
      ownSignalsOf(repository),
    ]);
    return c.json(companyView(company, people, signals, meeting, own, notSaved), 200);
  },
});
