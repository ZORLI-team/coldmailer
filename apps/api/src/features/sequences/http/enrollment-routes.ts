/**
 * Enrolments (F-032): enrol a contact by address in a sequence (manual
 * enrolment, before campaigns exist), list a sequence's enrolments, and stop
 * one. Enrolling and stopping need `campaigns.launch`; listing needs
 * `resources.read` (docs/permissions.md).
 */
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Database } from "@ce/db";
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { enrol } from "../enrol.ts";
import { SEQUENCE_ERRORS } from "../errors.ts";
import { enrollmentPage, findEnrollment, findSequence } from "../store.ts";
import { stopEnrollment } from "../transitions.ts";
import { assertFooterFor, campaignOfSequence, campaignPool } from "../campaign.ts";
import { enrolContextOf, sequencesOf } from "./context.ts";
import {
  enrolInputSchema,
  enrollmentPageSchema,
  enrollmentParamsSchema,
  enrollmentSchema,
  pageQuerySchema,
  sequenceParamsSchema,
} from "./schemas.ts";
import { CAMPAIGNS_LAUNCH, RESOURCES_READ } from "./sequence-routes.ts";
import { enrollmentsWithLook, enrollmentView, pageOf } from "./views.ts";

/** The contact's stored time zone (CR-071); contacts are imported, so it is loaded on first use. */
async function storedTimeZone(
  context: { runtime: { db: Database }; workspaceId: Id<"ws"> },
  email: string,
) {
  const { contactTimeZone } = await import("../../import/index.ts");
  return await contactTimeZone(
    context.runtime.db.forWorkspace(context.workspaceId),
    email.trim().toLowerCase(),
  );
}

const TAGS = ["sequences"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const signedOut = errorResponse("Not signed in.");

export const enrolRoute = defineRoute({
  idempotent: true,
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/{id}/enrollments",
    operationId: "enrolContact",
    tags: TAGS,
    summary: "Enrol a contact by email address; its first step waits for the send window",
    request: {
      params: sequenceParamsSchema,
      body: { required: true, content: { "application/json": { schema: enrolInputSchema } } },
    },
    responses: {
      201: json("The enrolment; its Workflow has started.", enrollmentSchema),
      400: errorResponse("The address, mailbox or time zone is not valid."),
      401: signedOut,
      403: errorResponse(
        `Missing \`${CAMPAIGNS_LAUNCH}\`, or the mailbox is someone else's private one, cannot send, or is not in the pool of the campaign the sequence runs for.`,
      ),
      404: errorResponse("No such sequence in this workspace."),
      409: errorResponse("The address is suppressed, or already in a running sequence here."),
      422: errorResponse(
        "The sequence runs for no campaign and the workspace has no compliance footer (`sequence.footer_required`), or no time zone was given and none is stored for the contact (`sequence.time_zone_needed`).",
      ),
      503: errorResponse("The sequence could not be started just now; try again."),
    },
  }),
  handler: async (c) => {
    const context = await enrolContextOf(c);
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    await assertFooterFor(context.runtime, context.logger, context.workspaceId, id);
    // Never UTC by default: a send window there is the middle of the night for most (CR-139).
    const timeZone = body.timeZone ?? (await storedTimeZone(context, body.email));
    if (timeZone === null) throw new AppError(SEQUENCE_ERRORS.timeZoneNeeded);
    // A campaign's sequence sends only from the campaign's pool (CR-139).
    const campaign = await campaignOfSequence(context.runtime.db, context.workspaceId, id);
    if (campaign !== null) {
      const pool = await campaignPool(context.runtime.db, context.workspaceId, campaign.id);
      if (!pool.includes(body.mailboxId))
        throw new AppError(SEQUENCE_ERRORS.mailboxNotInPool, {
          details: { mailboxId: body.mailboxId, campaignId: campaign.id },
        });
    }
    const row = await enrol(context, context.workspaceId, {
      sequenceId: id,
      mailboxId: body.mailboxId as Id<"mbx">,
      address: body.email,
      name: body.name,
      timeZone,
      values: body.values,
    });
    return c.json(enrollmentView(row), 201);
  },
});

export const listEnrollmentsRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}/enrollments",
    operationId: "listEnrollments",
    tags: TAGS,
    summary: "A sequence's enrolments, newest first",
    request: { params: sequenceParamsSchema, query: pageQuerySchema },
    responses: {
      200: json("A page of enrolments.", enrollmentPageSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${RESOURCES_READ}\`.`),
      404: errorResponse("No such sequence in this workspace."),
    },
  }),
  handler: async (c) => {
    const { runtime, workspaceId } = await sequencesOf(c);
    const { id } = c.req.valid("param");
    if ((await findSequence(runtime.db, workspaceId, id)) === null)
      throw new AppError(SEQUENCE_ERRORS.notFound);
    const before = c.req.valid("query").before ?? null;
    const rows = await enrollmentPage(runtime.db, workspaceId, id, before);
    return c.json(pageOf(rows, await enrollmentsWithLook(runtime, workspaceId, rows)), 200);
  },
});

export const stopEnrollmentRoute = defineRoute({
  permission: CAMPAIGNS_LAUNCH,
  route: createRoute({
    method: "post",
    path: "/{id}/stop",
    operationId: "stopEnrollment",
    tags: TAGS,
    summary: "Stop an enrolment: no further step is sent",
    request: { params: enrollmentParamsSchema },
    responses: {
      200: json("The enrolment, stopped (or as it ended before).", enrollmentSchema),
      401: signedOut,
      403: errorResponse(`Missing \`${CAMPAIGNS_LAUNCH}\`.`),
      404: errorResponse("No such enrolment in this workspace."),
    },
  }),
  handler: async (c) => {
    const context = await enrolContextOf(c);
    const { id } = c.req.valid("param");
    const row = await findEnrollment(context.runtime.db, context.workspaceId, id);
    if (row === null) throw new AppError(SEQUENCE_ERRORS.enrollmentNotFound);
    const cause = {
      correlationId: context.correlationId,
      causationId: null,
      actor: context.userId,
    };
    const stopped = await stopEnrollment(
      { runtime: context.runtime, logger: context.logger, cause },
      row,
      "stopped_by_person",
    );
    if (stopped !== null) await context.runs.wake(row.id as Id<"enr">);
    return c.json(enrollmentView(stopped ?? row), 200);
  },
});
