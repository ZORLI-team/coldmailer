/**
 * The results API (F-043): the rates of the workspace's sends by persona,
 * angle, step, mailbox and model (`resources.read`), and the threads
 * behind each of them (`threads.read_shared`, only for the mailboxes the
 * member may open: their own and the shared ones, AC-F043-3).
 */
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { defineRoute } from "../../../http/registry.ts";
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
} from "./schemas.ts";

const RESOURCES_READ = "resources.read";
const THREADS_READ = "threads.read_shared";
const TAGS = ["results"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const refusals = (permission: string) => ({
  400: errorResponse("The query is not valid."),
  401: errorResponse("Not signed in."),
  403: errorResponse(`Missing \`${permission}\`.`),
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
    summary: "Reply rates by persona, angle, step, mailbox and model, and drafts sent unedited",
    description:
      "Counted from the send, reply and approval events; opens and clicks are never counted.",
    request: { query: resultsQuerySchema },
    responses: { 200: json("The results.", resultsSchema), ...refusals(RESOURCES_READ) },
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
  permission: THREADS_READ,
  route: createRoute({
    method: "get",
    path: "/threads",
    operationId: "listResultThreads",
    tags: TAGS,
    summary: "The threads behind one result, newest first",
    request: { query: resultThreadsQuerySchema },
    responses: {
      200: json("A page of the threads counted.", resultThreadsSchema),
      ...refusals(THREADS_READ),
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
        offset: query.offset,
      },
      readable.mailboxes,
    );
    return c.json(page, 200);
  },
});
