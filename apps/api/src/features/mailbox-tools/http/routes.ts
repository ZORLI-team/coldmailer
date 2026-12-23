/**
 * The mailbox tools' routes (CR-163), registered at `/v1/mailboxes`:
 * reading and saving signatures, sending yourself a test email, and reading
 * a mailbox now. Reading signatures takes `resources.read`; the rest
 * `mailboxes.connect`, as connecting a mailbox does.
 */
import { parseId } from "@ce/core/ids";
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { viewerOf } from "../../../platform/ownership/http/index.ts";
import { listVisible } from "../../mailboxes/list.ts";
import { mailboxIdParamsSchema } from "../../mailboxes/http/schemas.ts";
import { saveSignature, signaturesFor } from "../signatures.ts";
import { syncMailboxNow } from "../sync.ts";
import { sendTestEmail } from "../test-email.ts";
import { ownAddressOf, sendContextOf } from "./context.ts";
import {
  saveSignatureSchema,
  signatureListSchema,
  signatureSchema,
  syncedSchema,
  testEmailSchema,
  testEmailSentSchema,
} from "./schemas.ts";

export const MAILBOXES_READ = "resources.read";
export const MAILBOXES_CONNECT = "mailboxes.connect";

const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const body = <Schema>(schema: Schema) => ({
  required: true,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");
const noMailbox = errorResponse("The workspace has no such mailbox you may use.");

export const listSignaturesRoute = defineRoute({
  permission: MAILBOXES_READ,
  route: createRoute({
    method: "get",
    path: "/signatures",
    operationId: "listSignatures",
    tags: ["mailboxes"],
    summary: "Your email signature, and each mailbox's",
    description:
      "Your own signature first, then the one of each mailbox you can send from. Every email and reply ends with " +
      "its mailbox's signature, else with the sender's own.",
    responses: {
      200: json("The signatures; an empty text where none is saved.", signatureListSchema),
      401: signedOut,
      403: errorResponse("Missing the `resources.read` permission."),
    },
  }),
  handler: async (c) => {
    const viewer = await viewerOf(c);
    const { runtime, coordinators } = await sendContextOf(c);
    const mailboxes = await listVisible({ runtime, coordinators }, viewer);
    const saved = await signaturesFor(
      runtime.db,
      viewer,
      mailboxes.map((mailbox) => parseId(mailbox.id, "mbx")),
    );
    const known = new Map(mailboxes.map((mailbox) => [mailbox.id as string, mailbox]));
    const items = saved.map((signature) => {
      const mailbox = signature.mailboxId === null ? undefined : known.get(signature.mailboxId);
      return {
        ...signature,
        address: mailbox?.address ?? null,
        editable: signature.mailboxId === null || viewer.isAdmin || mailbox?.mine === true,
      };
    });
    return c.json({ items }, 200);
  },
});

export const saveSignatureRoute = defineRoute({
  permission: MAILBOXES_CONNECT,
  route: createRoute({
    method: "put",
    path: "/signatures",
    operationId: "saveSignature",
    tags: ["mailboxes"],
    summary: "Save an email signature",
    description:
      "For a mailbox (everyone sending from it uses it), or your own, used where the mailbox has none. " +
      "Used from the next email on, replies included. A blank text removes it.",
    request: { body: body(saveSignatureSchema) },
    responses: {
      200: json("The signature as saved.", signatureSchema),
      400: errorResponse("The text is too long or not plain text."),
      401: signedOut,
      403: errorResponse(
        "Missing `mailboxes.connect`, or someone else connected the mailbox and you are not an Owner or Admin (`signature.not_allowed`).",
      ),
      404: noMailbox,
    },
  }),
  handler: async (c) => {
    const { mailboxId, text } = c.req.valid("json");
    const viewer = await viewerOf(c);
    const { runtime } = await sendContextOf(c);
    const saved = await saveSignature(
      { db: runtime.db, newId: runtime.newId, isAdmin: viewer.isAdmin },
      viewer,
      { mailboxId: mailboxId === null ? null : parseId(mailboxId, "mbx"), text },
    );
    c.get("logger").info("signature saved", { mailboxId, removed: saved.text === "" });
    return c.json(saved, 200);
  },
});

export const sendTestEmailRoute = defineRoute({
  permission: MAILBOXES_CONNECT,
  route: createRoute({
    method: "post",
    path: "/{id}/test-email",
    operationId: "sendTestEmail",
    tags: ["mailboxes"],
    summary: "Email yourself a test from a mailbox",
    description:
      "Sends one email from the mailbox to your own sign-in address and no one else: a short check, or an email of " +
      "a sequence with its slots filled, the footer and the signature, its subject marked `[Test]`. It counts " +
      "against the mailbox's daily cap and spacing, and in no result; it carries no unsubscribe link or tracking.",
    request: { params: mailboxIdParamsSchema, body: body(testEmailSchema) },
    responses: {
      200: json("The email as it was sent.", testEmailSentSchema),
      400: errorResponse("The body is not valid."),
      401: errorResponse("Not signed in as a person (an API key has no address of its own)."),
      403: errorResponse("Missing the `mailboxes.connect` permission."),
      404: errorResponse("No such mailbox, sequence, email of it, or contact with a first email."),
      409: errorResponse(
        "The mailbox may not send now (`test_email.wait` with `retryAt`, `test_email.mailbox_paused`), its domain does not pass, or the mail server refused it.",
      ),
    },
  }),
  handler: async (c) => {
    const { workspaceId, userId } = await viewerOf(c);
    const mailboxId = parseId(c.req.valid("param").id, "mbx");
    const sent = await sendTestEmail(
      await sendContextOf(c),
      { workspaceId, userId, address: await ownAddressOf(c) },
      { mailboxId, ...c.req.valid("json") },
      c.get("correlationId"),
    );
    return c.json(sent, 200);
  },
});

export const syncMailboxRoute = defineRoute({
  permission: MAILBOXES_CONNECT,
  route: createRoute({
    method: "post",
    path: "/{id}/sync",
    operationId: "syncMailbox",
    tags: ["mailboxes"],
    summary: "Read a mailbox for new mail now",
    description:
      "Reads new replies and bounces at once instead of at the next check, then answers the mailbox's health: " +
      "`reading.lastReadAt` says when it was read, and `reading.errorCode` why it could not be.",
    request: { params: mailboxIdParamsSchema },
    responses: {
      200: json("The mailbox's health after the read.", syncedSchema),
      401: signedOut,
      403: errorResponse("Missing the `mailboxes.connect` permission."),
      404: noMailbox,
      409: errorResponse("It needs reconnecting, or is stopped (`mailbox.not_readable`)."),
    },
  }),
  handler: async (c) => {
    const viewer = await viewerOf(c);
    const id = parseId(c.req.valid("param").id, "mbx");
    const { runtime, logger, coordinators } = await sendContextOf(c);
    const mailbox = await syncMailboxNow(
      { runtime, logger, coordinators },
      viewer,
      id,
      c.get("correlationId"),
    );
    return c.json({ mailbox }, 200);
  },
});
