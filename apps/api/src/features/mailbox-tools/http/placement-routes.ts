/**
 * Placement tests' routes (CR-252), registered at `/v1/mailboxes`: starting
 * one (`mailboxes.connect`, as a test email) and reading a mailbox's latest
 * (`resources.read`).
 */
import { createRoute } from "@hono/zod-openapi";
import { parseId } from "@ce/core/ids";
import { MAILBOXES_CONNECT, RESOURCES_READ } from "@ce/core/permissions";
import { itemsOf } from "../../../http/lists/index.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import {
  INVALID_BODY,
  jsonBody,
  jsonResponse,
  missingPermission,
  NOT_SIGNED_IN,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { viewerOf } from "../../../platform/ownership/http/index.ts";
import { mailboxIdParamsSchema } from "../../mailboxes/http/schemas.ts";
import { placementTestsOf, viewOf } from "../placement/list.ts";
import { startPlacementTest } from "../placement/start.ts";
import { sendContextOf } from "./context.ts";
import {
  placementTestListSchema,
  placementTestSchema,
  startPlacementTestSchema,
} from "./placement-schemas.ts";

export const listPlacementTestsRoute = defineRoute({
  chooses: itemsOf(placementTestListSchema),
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}/placement-tests",
    operationId: "listPlacementTests",
    tags: ["mailboxes"],
    summary: "Where a mailbox's placement tests landed",
    description:
      "The mailbox's latest tests, newest first: for each mailbox a copy went to, whether it is in the inbox, " +
      "another Gmail tab, spam, or was not found. Copies in mailboxes you may not use are left out.",
    request: { params: mailboxIdParamsSchema },
    responses: {
      200: jsonResponse("The tests.", placementTestListSchema),
      ...signInRefusals(RESOURCES_READ),
      404: errorResponse("The workspace has no such mailbox you may use."),
    },
  }),
  handler: async (c) => {
    const id = parseId(c.req.valid("param").id, "mbx");
    const items = await placementTestsOf(await sendContextOf(c), await viewerOf(c), id);
    return c.json({ items }, 200);
  },
});

export const startPlacementTestRoute = defineRoute({
  permission: MAILBOXES_CONNECT,
  route: createRoute({
    method: "post",
    path: "/{id}/placement-tests",
    operationId: "startPlacementTest",
    tags: ["mailboxes"],
    summary: "Test whether a mailbox's email reaches the inbox",
    description:
      "Sends one email from the mailbox to other mailboxes connected here that you may use, and to no one else, " +
      "then looks for it in each for up to PLACEMENT_WAIT_MINUTES. It counts as one send against the mailbox's " +
      "daily cap and spacing, and in no result. A copy to the mailbox's own domain says little about other people's inboxes.",
    request: { params: mailboxIdParamsSchema, body: jsonBody(startPlacementTestSchema) },
    responses: {
      201: jsonResponse("The test, its copies still waited for.", placementTestSchema),
      400: INVALID_BODY,
      401: NOT_SIGNED_IN,
      403: missingPermission(MAILBOXES_CONNECT),
      404: errorResponse("No such mailbox, sequence, email of it, or contact with a first email."),
      409: errorResponse(
        "No other mailbox to write to (`placement.no_mailbox`), or the mailbox may not send now: `test_email.wait` says when in `retryAt`, `test_email.mailbox_paused` why.",
      ),
      422: errorResponse(
        "A mailbox named in `to` cannot take a test, or the sending domain, the email's text or a recipient is refused.",
      ),
      502: errorResponse("The mail provider did not take the email."),
    },
  }),
  handler: async (c) => {
    const mailboxId = parseId(c.req.valid("param").id, "mbx");
    const test = await startPlacementTest(
      await sendContextOf(c),
      await viewerOf(c),
      { mailboxId, ...c.req.valid("json") },
      c.get("correlationId"),
    );
    return c.json(viewOf(test), 201);
  },
});
