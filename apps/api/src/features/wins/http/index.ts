/**
 * The win routes (CR-255), registered under `/v1/wins`. Reading needs
 * `resources.read`; recording one and taking it back need `threads.label`,
 * as saying what a reply means does.
 */
import { RESOURCES_READ, THREADS_LABEL } from "@ce/core/permissions";
import { wins } from "@ce/db";
import { createRoute } from "@hono/zod-openapi";
import { listRead, readPage } from "../../../http/lists/index.ts";
import { defineRoute, type ApiRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { jsonBody, jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { requestOf } from "../../tasks/http/context.ts";
import { recordWin, undoWin, type WinRow } from "../store.ts";
import {
  WIN_FIELDS,
  winInputSchema,
  winPageSchema,
  winParamsSchema,
  WINS,
  winSchema,
  winsQuerySchema,
} from "./schemas.ts";

const TAGS = ["wins"];

const view = (row: WinRow) => ({
  id: row.id,
  companyId: row.companyId,
  contactId: row.contactId,
  goal: row.goal,
  goalName: row.goalName,
  win: row.win,
  winName: row.winName,
  status: row.status,
  occurrence: row.occurrence,
  link: row.link,
  note: row.note,
  campaignId: row.campaignId,
  personaId: row.personaId,
  wonAt: row.wonAt,
  checkedAt: row.checkedAt,
  nextCheckAt: row.nextCheckAt,
  recordedBy: row.recordedBy,
  createdAt: row.createdAt,
});

const listWinsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listWins",
    tags: TAGS,
    summary: "What came of outreach, and what is still waited for, newest first",
    request: { query: winsQuerySchema },
    responses: {
      200: jsonResponse("A page of wins.", winPageSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { context } = await requestOf(c);
    const read = listRead(WINS, c.req.valid("query"), WIN_FIELDS);
    const { rows, ...next } = await readPage(context.repository, wins, read);
    return c.json({ items: read.trim(rows.map(view)), ...next }, 200);
  },
});

const recordWinRoute = defineRoute({
  permission: THREADS_LABEL,
  route: createRoute({
    method: "post",
    path: "/",
    operationId: "recordWin",
    tags: TAGS,
    summary: "Record that a person or company did what a goal wants, or ask to look for it",
    description:
      "Recording the same win again changes it; say `again` when they did it once more. Once one is recorded, agents are asked to look for the goal's other wins that say how to check them. A win counts in results for the campaign that last emailed them.",
    request: { body: jsonBody(winInputSchema) },
    responses: {
      200: jsonResponse("The win.", winSchema),
      400: errorResponse("A field is missing or too long, or the link is not an https address."),
      ...signInRefusals(THREADS_LABEL),
      404: errorResponse(
        "No such company or person (`win.subject_unknown`), or goal (`goal.not_found`).",
      ),
      422: errorResponse(
        "The goal has no such win (`win.unknown`), or it cannot be checked (`win.not_checkable`).",
      ),
    },
  }),
  handler: async (c) => {
    const { context, viewer } = await requestOf(c);
    return c.json(view(await recordWin(context, viewer.userId, c.req.valid("json"))), 200);
  },
});

const undoWinRoute = defineRoute({
  permission: THREADS_LABEL,
  route: createRoute({
    method: "post",
    path: "/{winId}/undo",
    operationId: "undoWin",
    tags: TAGS,
    summary: "Take a win back, or stop looking for it",
    request: { params: winParamsSchema },
    responses: {
      200: jsonResponse("The win, now `undone`.", winSchema),
      ...signInRefusals(THREADS_LABEL),
      404: errorResponse("No such win in this workspace (`win.not_found`)."),
    },
  }),
  handler: async (c) => {
    const { context, viewer } = await requestOf(c);
    return c.json(view(await undoWin(context, viewer.userId, c.req.valid("param").winId)), 200);
  },
});

export const winRoutes: readonly ApiRoute[] = [listWinsRoute, recordWinRoute, undoWinRoute];
