/**
 * The Mailboxes screen's routes (T-040), registered at `/v1/mailboxes`
 * beside the connection routes: every mailbox's health and sending
 * (`resources.read`), and resuming a mailbox the bounce rate paused
 * (`mailboxes.connect`; its owner, or an Owner or Admin).
 */
import { parseId } from "@ce/core/ids";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import type { AppEnv } from "../../../http/types.ts";
import type { CoordinatorBindings } from "../../../objects/mailbox-coordinator/client.ts";
import { viewerOf } from "../../../platform/ownership/http/index.ts";
import type { Viewer } from "../../../platform/ownership/index.ts";
import { mailboxIdParamsSchema } from "../../mailboxes/http/schemas.ts";
import { listHealth, type HealthContext } from "../health.ts";
import { resumeMailbox } from "../resume.ts";
import { mailboxHealthListSchema, resumedSchema } from "./schemas.ts";

export const MAILBOXES_READ = "resources.read";
export const MAILBOXES_CONNECT = "mailboxes.connect";

const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});

/** The coordinators' binding, read where the Worker runs (not where the OpenAPI file is written). */
async function coordinatorBindings(): Promise<CoordinatorBindings> {
  const { env } = await import("cloudflare:workers");
  return env;
}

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
    coordinators: (await coordinatorBindings()).MAILBOX_COORDINATOR,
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
      "BOUNCE_PAUSE_WINDOW_DAYS that pauses a mailbox above BOUNCE_PAUSE_RATE.",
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

export const resumeMailboxRoute = defineRoute({
  permission: MAILBOXES_CONNECT,
  route: createRoute({
    method: "post",
    path: "/{id}/resume",
    operationId: "resumeMailboxSends",
    tags: ["mailboxes"],
    summary: "Resume a mailbox the bounce rate paused",
    description:
      "Lifts the bounce pause (`mailbox.resumed`, reason `manual`) and starts the bounce window over. " +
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
