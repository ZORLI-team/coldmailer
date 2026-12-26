/**
 * The results API (F-043): the rates of the workspace's sends by persona,
 * angle, step, mailbox and model (`resources.read`), and the threads
 * behind each of them (`threads.read_shared`, only for the mailboxes the
 * member may open: their own and the shared ones, AC-F043-3).
 */
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { RESOURCES_READ, THREADS_READ_SHARED } from "@ce/core/permissions";
import { jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { defineRoute, type Permission } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import type { AppEnv } from "../../../http/types.ts";
import { signedInUser } from "../../../platform/ownership/http/viewer.ts";
import { visibleMailboxes } from "../../inbox/visible.ts";
import { resultThreads } from "../threads.ts";
import { periodStart } from "../days.ts";
import { resultsView } from "../view.ts";
import {
  resultsQuerySchema,
  resultsSchema,
  resultThreadsQuerySchema,
  resultThreadsSchema,
  RESULT_THREAD_FIELDS,
} from "./schemas.ts";

const TAGS = ["results"];
const refusals = (permission: Permission) => ({
  400: errorResponse("The query is not valid."),
  ...signInRefusals(permission),
});

let clock: () => number = Date.now;

/** Replaces the results' clock in requests; answers the previous one. Tests only. */
export function setResultsClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

async function workspaceOf(c: Context<AppEnv>) {
  const { workspaceId } = await signedInUser(c);
  return createEventRuntime(c.env, { now: () => clock() }).db.forWorkspace(workspaceId);
}

/**
 * The mailboxes whose threads the member may open: their own and the shared
 * ones. Members' private mailboxes are counted in the results but their
 * threads are never listed, for admins too (their content is private).
 */
async function readableMailboxes(c: Context<AppEnv>) {
  const { workspaceId, userId } = await signedInUser(c);
  const db = createEventRuntime(c.env, { now: () => clock() }).db;
  const viewer = { workspaceId, userId, isAdmin: false, adminsReadPrivateContent: false };
  return { db, workspaceId, mailboxes: await visibleMailboxes(db, c.env.CACHE, viewer) };
}

export const getResultsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "getResults",
    tags: TAGS,
    summary: "Reply rates by persona, angle, step, mailbox and writer, and drafts sent unedited",
    description:
      "Counted from the send, reply and approval events; opens and clicks are never counted.",
    request: { query: resultsQuerySchema },
    responses: { 200: jsonResponse("The results.", resultsSchema), ...refusals(RESOURCES_READ) },
  }),
  handler: async (c) => {
    const query = c.req.valid("query");
    const view = await resultsView(await workspaceOf(c), {
      campaignId: query.campaignId ?? null,
      days: query.days,
      now: clock(),
    });
    return c.json(view, 200);
  },
});

export const getResultThreadsRoute = defineRoute({
  permission: THREADS_READ_SHARED,
  route: createRoute({
    method: "get",
    path: "/threads",
    operationId: "listResultThreads",
    tags: TAGS,
    summary: "The threads behind one result, newest first",
    request: { query: resultThreadsQuerySchema },
    responses: {
      200: jsonResponse("A page of the threads counted.", resultThreadsSchema),
      ...refusals(THREADS_READ_SHARED),
    },
  }),
  handler: async (c) => {
    const query = c.req.valid("query");
    const readable = await readableMailboxes(c);
    const since = Date.parse(`${periodStart(clock(), query.days)}T00:00:00Z`);
    const page = await resultThreads(
      readable.db.forWorkspace(readable.workspaceId),
      {
        dimension: query.dimension,
        key: query.key,
        measure: query.measure,
        campaignId: query.campaignId ?? null,
        since,
      },
      readable.mailboxes,
      query,
    );
    const { trim } = RESULT_THREAD_FIELDS.of(query.fields);
    return c.json({ ...page, items: trim(page.items) }, 200);
  },
});
