/**
 * `GET /u/{token}` (AC-F023-2): the confirm page with an Unsubscribe button.
 * Showing it never suppresses, so a link scanner or prefetcher that opens
 * the link changes nothing (HEAD is answered the same way, without a body).
 * Public: the signed token stands for the recipient. Not in openapi.json:
 * a page for people, which the typed client never calls.
 */
import { createRoute } from "@hono/zod-openapi";
import { isUnsubscribeToken } from "../../../features/suppression/index.ts";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { unsubscribeOf } from "./context.ts";
import { PAGE_HEADERS, renderUnsubscribePage } from "./page.ts";
import { pageContent, unsubscribeParamsSchema } from "./schemas.ts";

const NOT_FOUND = 404;

export const showUnsubscribeRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "get",
    path: "/{token}",
    operationId: "showUnsubscribePage",
    hide: true,
    tags: ["unsubscribe"],
    summary: "Show the unsubscribe confirm page",
    request: { params: unsubscribeParamsSchema },
    responses: {
      200: { description: "The confirm page with an Unsubscribe button.", content: pageContent },
      404: { description: "The link does not work: the token is not ours.", content: pageContent },
    },
  }),
  handler: async (c) => {
    const { token } = c.req.valid("param");
    const { masterKey } = unsubscribeOf(c);
    const valid = await isUnsubscribeToken(masterKey, token);
    return c.html(
      renderUnsubscribePage(valid ? "confirm" : "invalid"),
      valid ? 200 : NOT_FOUND,
      PAGE_HEADERS,
    );
  },
});
