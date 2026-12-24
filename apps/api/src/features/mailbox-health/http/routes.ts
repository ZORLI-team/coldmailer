/**
 * The Mailboxes screen's routes (T-040), registered at `/v1/mailboxes`
 * beside the connection routes: every mailbox's health and sending
 * (`resources.read`), and pausing or resuming a mailbox's sends
 * (`mailboxes.connect`; its owner, or an Owner or Admin), and a mailbox's own
 * bounce limits (`settings.update`, as the workspace's; CR-183).
 */
import { parseId } from "@ce/core/ids";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { workerEnv } from "../../../config/index.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import type { AppEnv } from "../../../http/types.ts";
import { viewerOf } from "../../../platform/ownership/http/index.ts";
import type { Viewer } from "../../../platform/ownership/index.ts";
import { mailboxIdParamsSchema } from "../../mailboxes/http/schemas.ts";
import { listHealth, type HealthContext } from "../health.ts";
import { saveBounceLimits } from "../limits.ts";
import { pauseMailbox, resumeMailbox } from "../pause.ts";
import {
  limitedSchema,
  mailboxHealthListSchema,
  pausedSchema,
  resumedSchema,
  saveBounceLimitsSchema,
} from "./schemas.ts";

export const MAILBOXES_READ = "resources.read";
export const MAILBOXES_CONNECT = "mailboxes.connect";
export const SETTINGS_UPDATE = "settings.update";

const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});

export type HealthViewerResolver = (c: Context<AppEnv>) => Promise<Viewer>;

let resolveViewer: HealthViewerResolver = viewerOf;

/** Replaces how the routes learn who is looking; answers the previous resolver. Tests only. */
export function setHealthViewerResolver(next: HealthViewerResolver): HealthViewerResolver {
  const previous = resolveViewer;
  resolveViewer = next;
  return previous;
}

async function healthOf(c: Context<AppEnv>): Promise<HealthContext> {
  return {
    runtime: createEventRuntime(c.env),
    logger: c.get("logger"),
    coordinators: (await workerEnv()).MAILBOX_COORDINATOR,
  };
}

export const listMailboxHealthRoute = defineRoute({
  permission: MAILBOXES_READ,
  route: createRoute({
    method: "get",
    path: "/health",
    operationId: "getMailboxHealth",
    tags: ["mailboxes"],
    summary: "Every mailbox's health and sending today",
    description:
      "Your mailboxes and the shared ones (for Owners and Admins, also members' private ones, as metadata): " +
      "connection status, today's sends against today's cap on the ramp, warm-up, and the bounce rate over " +
      "BOUNCE_PAUSE_WINDOW_DAYS with the rate and the fewest bounces that pause the mailbox, " +
      "with the emails refused by spam filters or reported as spam.",
    responses: {
      200: json("The mailboxes, by address.", mailboxHealthListSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `resources.read` permission."),
    },
  }),
  handler: async (c) => {
    const viewer = await resolveViewer(c);
    return c.json({ items: await listHealth(await healthOf(c), viewer) }, 200);
  },
});

export const pauseMailboxRoute = defineRoute({
  permission: MAILBOXES_CONNECT,
  route: createRoute({
    method: "post",
    path: "/{id}/pause",
    operationId: "pauseMailboxSends",
    tags: ["mailboxes"],
    summary: "Pause a mailbox's sends",
    description:
      "Stops every send from the mailbox, replies included, until a person resumes it (`mailbox.paused`, reason `manual`). " +
      "Its sequences wait, and its replies are still read. A mailbox that is already paused is answered as it is.",
    request: { params: mailboxIdParamsSchema },
    responses: {
      200: json("The mailbox's health after the pause.", pausedSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse(
        "Missing `mailboxes.connect`, or neither its owner nor an Owner or Admin.",
      ),
      404: errorResponse("The workspace has no such mailbox you may see."),
    },
  }),
  handler: async (c) => {
    const id = parseId(c.req.valid("param").id, "mbx");
    const viewer = await resolveViewer(c);
    const mailbox = await pauseMailbox(await healthOf(c), viewer, id, c.get("correlationId"));
    return c.json({ mailbox }, 200);
  },
});

export const resumeMailboxRoute = defineRoute({
  permission: MAILBOXES_CONNECT,
  route: createRoute({
    method: "post",
    path: "/{id}/resume",
    operationId: "resumeMailboxSends",
    tags: ["mailboxes"],
    summary: "Resume a paused mailbox",
    description:
      "Lifts the pause (`mailbox.resumed`, reason `manual`) and, unless a person paused it, starts counting bounces, refusals and spam reports afresh. " +
      "A mailbox that is not paused is answered as it is; one that needs reconnecting stays paused.",
    request: { params: mailboxIdParamsSchema },
    responses: {
      200: json("The mailbox's health after the resume.", resumedSchema),
      401: errorResponse("Not signed in."),
      403: errorResponse(
        "Missing `mailboxes.connect`, or neither its owner nor an Owner or Admin.",
      ),
      404: errorResponse("The workspace has no such mailbox you may see."),
    },
  }),
  handler: async (c) => {
    const id = parseId(c.req.valid("param").id, "mbx");
    const viewer = await resolveViewer(c);
    const mailbox = await resumeMailbox(await healthOf(c), viewer, id, c.get("correlationId"));
    return c.json({ mailbox }, 200);
  },
});

export const saveBounceLimitsRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  route: createRoute({
    method: "put",
    path: "/{id}/bounce-limits",
    operationId: "saveBounceLimits",
    tags: ["mailboxes"],
    summary: "Set a mailbox's own bounce limits",
    description:
      "Replaces both: the bounce rate and the fewest bounces, over BOUNCE_PAUSE_WINDOW_DAYS, that pause this mailbox. " +
      "Null follows the workspace's `sending` setting. Used from the next bounce on; a paused mailbox stays paused.",
    request: {
      params: mailboxIdParamsSchema,
      body: {
        required: true,
        content: { "application/json": { schema: saveBounceLimitsSchema } },
      },
    },
    responses: {
      200: json("The mailbox's health with its limits.", limitedSchema),
      400: errorResponse("A value is out of range."),
      401: errorResponse("Not signed in."),
      403: errorResponse("Missing the `settings.update` permission."),
      404: errorResponse("The workspace has no such mailbox you may see."),
      422: errorResponse("The rate goes past the limit set for the instance."),
    },
  }),
  handler: async (c) => {
    const id = parseId(c.req.valid("param").id, "mbx");
    const viewer = await resolveViewer(c);
    const mailbox = await saveBounceLimits(
      await healthOf(c),
      viewer,
      id,
      c.req.valid("json"),
      c.get("correlationId"),
    );
    return c.json({ mailbox }, 200);
  },
});
