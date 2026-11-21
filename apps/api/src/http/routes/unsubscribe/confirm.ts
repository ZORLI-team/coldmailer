/**
 * `POST /u/{token}` (AC-F023-2, RFC 8058): suppresses the token's address at
 * once, everywhere. Mail clients send `List-Unsubscribe=One-Click` here
 * when the recipient clicks Unsubscribe; the confirm page's button posts
 * the same with `confirm=page`. The body is read only as a form, and
 * anything else counts as a one-click request: the signed token is what
 * matters. Answers the "you are unsubscribed" page, also when the address
 * was already suppressed; a token that is not ours suppresses nothing.
 */
import { createRoute } from "@hono/zod-openapi";
import { unsubscribe } from "../../../features/suppression/index.ts";
import { defineRoute, PUBLIC } from "../../registry.ts";
import { unsubscribeOf } from "./context.ts";
import { CONFIRM_FIELD, CONFIRM_VALUE, PAGE_HEADERS, renderUnsubscribePage } from "./page.ts";
import { pageContent, unsubscribeParamsSchema } from "./schemas.ts";

const NOT_FOUND = 404;
const FORM_TYPES = ["application/x-www-form-urlencoded", "multipart/form-data"];

async function sourceOf(request: Request): Promise<"one_click" | "confirm_page"> {
  const type = request.headers.get("content-type") ?? "";
  if (!FORM_TYPES.some((form) => type.toLowerCase().startsWith(form))) return "one_click";
  const form = await request.formData().catch(() => null);
  return form?.get(CONFIRM_FIELD) === CONFIRM_VALUE ? "confirm_page" : "one_click";
}

export const confirmUnsubscribeRoute = defineRoute({
  permission: PUBLIC,
  route: createRoute({
    method: "post",
    path: "/{token}",
    operationId: "unsubscribe",
    hide: true,
    tags: ["unsubscribe"],
    summary: "Unsubscribe: one click (RFC 8058) or the confirm page's button",
    request: { params: unsubscribeParamsSchema },
    responses: {
      200: { description: "The address is suppressed everywhere.", content: pageContent },
      404: { description: "The link does not work: nothing was suppressed.", content: pageContent },
    },
  }),
  handler: async (c) => {
    const { token } = c.req.valid("param");
    const outcome = await unsubscribe(unsubscribeOf(c), token, await sourceOf(c.req.raw));
    return outcome === "invalid_token"
      ? c.html(renderUnsubscribePage("invalid"), NOT_FOUND, PAGE_HEADERS)
      : c.html(renderUnsubscribePage("unsubscribed"), 200, PAGE_HEADERS);
  },
});
