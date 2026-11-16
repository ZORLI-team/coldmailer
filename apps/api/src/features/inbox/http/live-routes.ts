/**
 * Live updates (AC-F028-4): `POST /v1/live/tickets` hands a signed-in
 * member a one-time ticket naming the mailboxes they may read; `GET
 * /v1/live?ticket=` (public: the ticket is the credential) upgrades to a
 * WebSocket held by the workspace's WorkspaceLive object.
 */
import { createRoute } from "@hono/zod-openapi";
import { AppError } from "@ce/core/errors";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { defineRoute, PUBLIC } from "../../../http/registry.ts";
import {
  LIVE_VIEWER_HEADER,
  liveFor,
  type LiveBindings,
} from "../../../objects/workspace-live/client.ts";
import { INBOX_ERRORS } from "../errors.ts";
import { issueTicket, redeemTicket } from "../live.ts";
import { readable } from "../visible.ts";
import { inboxNow, inboxOf } from "./context.ts";
import { liveQuerySchema, ticketSchema } from "./schemas.ts";
import { THREADS_READ } from "./thread-routes.ts";

export const LIVE_PATH = "/v1/live";

/** The objects' binding, read where the Worker runs (not where the OpenAPI file is written). */
async function liveBindings(): Promise<LiveBindings> {
  const { env } = await import("cloudflare:workers");
  return env;
}

export const issueLiveTicketRoute = defineRoute({
  permission: THREADS_READ,
  route: createRoute({
    method: "post",
    path: "/tickets",
    operationId: "issueLiveTicket",
    tags: ["inbox"],
    summary: "Get a one-time ticket to open the inbox's live updates",
    responses: {
      200: {
        description: "The ticket and the address to open with a WebSocket.",
        content: { "application/json": { schema: ticketSchema } },
      },
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `threads.read_shared` permission."),
    },
  }),
  handler: async (c) => {
    const request = await inboxOf(c);
    const issued = await issueTicket(
      c.env.CACHE,
      {
        workspaceId: request.viewer.workspaceId,
        userId: request.viewer.userId,
        mailboxIds: readable(request.mailboxes).map((mailbox) => mailbox.id),
      },
      inboxNow(),
    );
    return c.json({ ...issued, url: `${LIVE_PATH}?ticket=${issued.ticket}` }, 200);
  },
});

export const openLiveRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "openLive",
    // A WebSocket upgrade, not an API call: left out of the OpenAPI document
    // and the typed client (it answers 101, never JSON).
    hide: true,
    tags: ["inbox"],
    summary: "Open the inbox's live updates (WebSocket)",
    description:
      'Messages are JSON: `{ "type": "thread.changed", "threadId", "mailboxId" }` for each thread you may read that changed. Close code 4001 asks for a new ticket.',
    request: { query: liveQuerySchema },
    responses: {
      101: { description: "Switching to the WebSocket." },
      400: errorResponse("The ticket is malformed."),
      401: errorResponse("The ticket is unknown, used or expired."),
      426: errorResponse("The request is not a WebSocket upgrade."),
    },
  }),
  handler: async (c) => {
    if (c.req.header("Upgrade")?.toLowerCase() !== "websocket")
      throw new AppError(INBOX_ERRORS.upgradeRequired);
    const { workspaceId, viewer } = await redeemTicket(
      c.env.CACHE,
      c.req.valid("query").ticket,
      inboxNow(),
    );
    const headers = new Headers({ Upgrade: "websocket" });
    headers.set(LIVE_VIEWER_HEADER, JSON.stringify(viewer));
    const forwarded = new Request("https://workspace-live.internal/connect", { headers });
    return liveFor((await liveBindings()).WORKSPACE_LIVE, workspaceId).fetch(forwarded);
  },
});
