/**
 * The mailboxes API (F-018), registered at `/v1/mailboxes`: the member's
 * mailboxes, what they may connect through, the OAuth start, SMTP and IMAP
 * connect, and removal. Connecting and removing need `mailboxes.connect`
 * (docs/permissions.md); saving a password and removing a mailbox need a
 * recent sign-in. The OAuth callback is in `./callback-route.ts`.
 */
import { createRoute } from "@hono/zod-openapi";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { parseId } from "@ce/core/ids";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { listVisible } from "../list.ts";
import { connectOptions } from "../options.ts";
import { startOAuth } from "../oauth/start.ts";
import { removeMailbox } from "../remove.ts";
import { connectSmtp } from "../smtp/connect.ts";
import { actorOf, appOriginOf, mailboxesOf } from "./context.ts";
import {
  authorizationSchema,
  connectedSchema,
  connectOptionsSchema,
  mailboxIdParamsSchema,
  mailboxListSchema,
  removedSchema,
  smtpMailboxSchema,
  startOAuthSchema,
} from "./schemas.ts";

export const MAILBOXES_READ = "resources.read";
export const MAILBOXES_CONNECT = "mailboxes.connect";

const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});

export const listMailboxesRoute = defineRoute({
  permission: MAILBOXES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listMailboxes",
    tags: ["mailboxes"],
    summary: "List the mailboxes you connected and the ones shared with the workspace",
    responses: {
      200: json("Your mailboxes and the workspace's shared ones, by address.", mailboxListSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `resources.read` permission."),
    },
  }),
  handler: async (c) => {
    const actor = await actorOf(c);
    return c.json({ items: await listVisible(await mailboxesOf(c), actor) }, 200);
  },
});

export const connectOptionsRoute = defineRoute({
  permission: MAILBOXES_CONNECT,
  route: createRoute({
    method: "get",
    path: "/connect-options",
    operationId: "getMailboxConnectOptions",
    tags: ["mailboxes"],
    summary: "What a mailbox may be connected through",
    description:
      "The usable provider apps (the workspace's own by name, then the instance's), whether " +
      "this server can connect Google, Microsoft and SMTP and IMAP mailboxes, and the ports accepted.",
    responses: {
      200: json("The apps and kinds of mailbox available.", connectOptionsSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `mailboxes.connect` permission."),
    },
  }),
  handler: async (c) => {
    const { workspaceId } = await actorOf(c);
    return c.json(await connectOptions(await mailboxesOf(c), workspaceId), 200);
  },
});

export const startOAuthRoute = defineRoute({
  permission: MAILBOXES_CONNECT,
  route: createRoute({
    method: "post",
    path: "/oauth/start",
    operationId: "startMailboxOAuth",
    tags: ["mailboxes"],
    summary: "Start connecting a Google or Microsoft mailbox",
    description:
      "Saves a one-time state with a PKCE verifier for OAUTH_STATE_TTL_SECONDS and answers the " +
      "provider's sign-in page. The provider sends the person back to `/v1/mailboxes/oauth/callback`.",
    request: {
      body: { required: true, content: { "application/json": { schema: startOAuthSchema } } },
    },
    responses: {
      200: json("Where to send the person to sign in.", authorizationSchema),
      400: errorResponse("The request did not come from an app origin the API allows."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing `mailboxes.connect`, or the workspace is archived."),
      404: errorResponse("The workspace may use no such provider app."),
      422: errorResponse("The provider app is disabled, Broken or its secret has expired."),
      503: errorResponse("This server has no adapter for the app's provider yet."),
    },
  }),
  handler: async (c) => {
    const body = c.req.valid("json");
    const answer = await startOAuth(await mailboxesOf(c), {
      actor: await actorOf(c),
      providerAppId: parseId(body.providerAppId, "app"),
      visibility: body.visibility,
      returnTo: appOriginOf(c),
    });
    return c.json(answer, 200);
  },
});

export const connectSmtpRoute = defineRoute({
  permission: MAILBOXES_CONNECT,
  recentSignIn: true,
  route: createRoute({
    method: "post",
    path: "/smtp",
    operationId: "connectSmtpMailbox",
    tags: ["mailboxes"],
    summary: "Connect a mailbox with SMTP and IMAP",
    description:
      "Only SMTP ports 465 and 587 and IMAP port 993 are accepted. Both servers are signed in " +
      "to before anything is saved; the password goes to the vault. In hosted mode a new " +
      "address is also checked: one check email is sent to it and looked for over IMAP; when " +
      "it is not found, 409 `mailbox.address_unproven` asks for the code that email carries.",
    request: {
      body: { required: true, content: { "application/json": { schema: smtpMailboxSchema } } },
    },
    responses: {
      201: json("The mailbox, connected or reconnected.", connectedSchema),
      400: errorResponse("A port other than 465 or 587 (SMTP) and 993 (IMAP)."),
      401: errorResponse("Not signed in."),
      403: errorResponse(
        "Missing `mailboxes.connect`, a recent sign-in, or the workspace is archived.",
      ),
      409: errorResponse(
        "The address is connected elsewhere, or (hosted mode) it needs the check email's code.",
      ),
      422: errorResponse("A server refused the sign-in or could not be reached, or a wrong code."),
      503: errorResponse("This server has no SMTP and IMAP adapter yet."),
    },
  }),
  handler: async (c) => {
    const body = c.req.valid("json");
    const context = await mailboxesOf(c);
    const actor = await actorOf(c);
    const { mailbox, reconnect } = await connectSmtp(context, {
      actor,
      visibility: body.visibility,
      address: body.address,
      displayName: body.displayName ?? null,
      username: body.username ?? body.address,
      password: body.password,
      smtp: body.smtp,
      imap: body.imap,
      verificationCode: body.verificationCode ?? null,
    });
    const view = (await listVisible(context, actor)).find((item) => item.id === mailbox.id);
    if (view === undefined) throw new AppError(CORE_ERRORS.unexpected);
    return c.json({ mailbox: view, reconnected: reconnect }, 201);
  },
});

export const removeMailboxRoute = defineRoute({
  permission: MAILBOXES_CONNECT,
  recentSignIn: true,
  route: createRoute({
    method: "delete",
    path: "/{id}",
    operationId: "removeMailbox",
    tags: ["mailboxes"],
    summary: "Remove a mailbox you connected",
    description:
      "Stops its sync and sends, revokes its tokens at the provider, wipes its secrets from " +
      "the vault and frees its address.",
    request: { params: mailboxIdParamsSchema },
    responses: {
      200: json("The mailbox is removed.", removedSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing `mailboxes.connect` or a recent sign-in, or not your mailbox."),
      404: errorResponse("The workspace has no such mailbox."),
    },
  }),
  handler: async (c) => {
    const id = parseId(c.req.valid("param").id, "mbx");
    const removed = await removeMailbox(await mailboxesOf(c), await actorOf(c), id);
    return c.json(
      { removed: { id: removed.mailboxId, revokedAtProvider: removed.revokedAtProvider } },
      200,
    );
  },
});
