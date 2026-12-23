/**
 * The mailboxes' sender details (CR-164), registered at `/v1/mailboxes`.
 * Reading takes `resources.read`, saving `mailboxes.connect`, as signatures do.
 */
import { parseId } from "@ce/core/ids";
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { viewerOf } from "../../../platform/ownership/http/index.ts";
import { sendContextOf } from "../../mailbox-tools/http/context.ts";
import { mailboxIdParamsSchema } from "../../mailboxes/http/schemas.ts";
import { listVisible } from "../../mailboxes/list.ts";
import { detailsOf, saveSenderDetails, senderDetailsFor } from "../details.ts";
import {
  saveSenderDetailsSchema,
  senderDetailsListSchema,
  senderDetailsSchema,
} from "./schemas.ts";

export const MAILBOXES_READ = "resources.read";
export const MAILBOXES_CONNECT = "mailboxes.connect";

const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});

export const listSenderDetailsRoute = defineRoute({
  permission: MAILBOXES_READ,
  route: createRoute({
    method: "get",
    path: "/sender-details",
    operationId: "listSenderDetails",
    tags: ["mailboxes"],
    summary: "Each mailbox's sender details",
    description:
      "What the {{sender_...}} tags say in an email, footer or signature that leaves from each mailbox you can send from.",
    responses: {
      200: json("The details, by mailbox; blank where none are saved.", senderDetailsListSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `resources.read` permission."),
    },
  }),
  handler: async (c) => {
    const viewer = await viewerOf(c);
    const { runtime, coordinators } = await sendContextOf(c);
    const mailboxes = await listVisible({ runtime, coordinators }, viewer);
    const saved = await senderDetailsFor(
      runtime.db,
      viewer.workspaceId,
      mailboxes.map((mailbox) => mailbox.id),
    );
    const items = mailboxes.map((mailbox) => {
      const details = saved.get(mailbox.id) ?? detailsOf(undefined);
      return {
        mailboxId: mailbox.id,
        ...details,
        tags: [...details.tags],
        address: mailbox.address,
        displayName: mailbox.displayName,
        editable: viewer.isAdmin || mailbox.mine,
      };
    });
    return c.json({ items }, 200);
  },
});

export const saveSenderDetailsRoute = defineRoute({
  permission: MAILBOXES_CONNECT,
  route: createRoute({
    method: "put",
    path: "/{id}/sender-details",
    operationId: "saveSenderDetails",
    tags: ["mailboxes"],
    summary: "Save a mailbox's sender details",
    description:
      "Replaces them all. Used from the next email on, in signatures, footers and sequences already running.",
    request: {
      params: mailboxIdParamsSchema,
      body: {
        required: true,
        content: { "application/json": { schema: saveSenderDetailsSchema } },
      },
    },
    responses: {
      200: json("The details as saved.", senderDetailsSchema),
      400: errorResponse("A value is too long or not one line, or a tag's name is not allowed."),
      401: errorResponse("Not signed in."),
      403: errorResponse(
        "Missing `mailboxes.connect`, or someone else connected the mailbox and you are not an Owner or Admin (`sender_details.not_allowed`).",
      ),
      404: errorResponse("The workspace has no such mailbox you may use."),
    },
  }),
  handler: async (c) => {
    const viewer = await viewerOf(c);
    const mailboxId = parseId(c.req.valid("param").id, "mbx");
    const { runtime } = await sendContextOf(c);
    const saved = await saveSenderDetails(
      { db: runtime.db, isAdmin: viewer.isAdmin },
      viewer,
      mailboxId,
      c.req.valid("json"),
    );
    c.get("logger").info("sender details saved", { mailboxId });
    return c.json({ mailboxId, ...saved, tags: [...saved.tags] }, 200);
  },
});
