/**
 * The review queue API (F-041), registered as `/v1/review`: the queue
 * (best fit first), one contact's angle with its evidence, and approving
 * (with edits, then enrolling) or rejecting it with a reason, and undoing
 * one's own rejection within REVIEW_UNDO_SECONDS (CR-123). Reading
 * needs `resources.read`; deciding needs `drafts.approve`, as approving a
 * reply draft does (Reviewers approve too; docs/REFERENCE.md).
 */
import { createRoute } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { AGENT_WRITER, WRITTEN_BY_HEADER } from "../../approval/written.ts";
import { reviewDetail } from "../detail.ts";
import { editFirstEmail } from "../edit.ts";
import { approveOne } from "../groups/approve-one.ts";
import { reviewQueue } from "../queue.ts";
import { rejectAngle, undoRejection } from "../reject.ts";
import { approveContextOf, reviewContextOf } from "./context.ts";
import {
  approveSchema,
  contactParamsSchema,
  decisionSchema,
  editEmailSchema,
  itemQuerySchema,
  queuePageSchema,
  queueQuerySchema,
  rejectSchema,
  reviewItemSchema,
  undoneSchema,
  undoSchema,
} from "./schemas.ts";

export const RESOURCES_READ = "resources.read";
export const DRAFTS_APPROVE = "drafts.approve";
const TAGS = ["review"];
const json = <Schema>(description: string, schema: Schema) => ({
  description,
  content: { "application/json": { schema } },
});
const body = <Schema>(schema: Schema) => ({
  required: true,
  content: { "application/json": { schema } },
});
const refusals = (permission: string) => ({
  401: errorResponse("Not signed in."),
  403: errorResponse(`Missing \`${permission}\`.`),
});
const notFound = errorResponse(
  "No such angle for this contact, or its persona is not one you may see (`review.not_found`).",
);

export const listQueueRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "listReviewQueue",
    tags: TAGS,
    summary: "Researched contacts waiting for review, the best-fitting companies first",
    request: { query: queueQuerySchema },
    responses: {
      200: json("A page of the queue.", queuePageSchema),
      ...refusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { member, runtime } = await reviewContextOf(c);
    const page = await reviewQueue(runtime.db, member, c.req.valid("query").offset ?? 0);
    return c.json(page, 200);
  },
});

export const getItemRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{contactId}",
    operationId: "getReviewItem",
    tags: TAGS,
    summary: "A contact's newest angle: the first email, its numbered claims and their sources",
    request: { params: contactParamsSchema, query: itemQuerySchema },
    responses: {
      200: json("The angle, its evidence and the decision once made.", reviewItemSchema),
      ...refusals(RESOURCES_READ),
      404: notFound,
    },
  }),
  handler: async (c) => {
    const { member, runtime } = await reviewContextOf(c);
    const item = await reviewDetail(
      runtime.db,
      member,
      c.req.valid("param").contactId,
      c.req.valid("query").campaignId,
    );
    return c.json(item, 200);
  },
});

export const editEmailRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "put",
    path: "/{contactId}/email",
    operationId: "editFirstEmail",
    tags: TAGS,
    summary: "Improve a first email that waits for approval",
    description:
      "Changes the text of its AI slots; it still waits for a person to approve it, who is told it was edited. " +
      "Refused when a slot is left empty, the email is over the first-email limits, or it states a figure that is in none of its saved sources.",
    request: { params: contactParamsSchema, body: body(editEmailSchema) },
    responses: {
      200: json("The review item with the new email.", reviewItemSchema),
      400: errorResponse("The body is not valid."),
      ...refusals(DRAFTS_APPROVE),
      404: notFound,
      409: errorResponse(
        "Already decided (`review.already_reviewed`), or from an older research run (`review.angle_stale`).",
      ),
      422: errorResponse(
        "An unknown slot (`review.slot_unknown`), an empty one (`template.slot_empty`), too long or too many links (`template.lint_failed`), or an unsupported figure (`review.figure_unsupported`).",
      ),
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const { contactId } = c.req.valid("param");
    const item = await editFirstEmail(context, context.member, {
      contactId,
      ...c.req.valid("json"),
      byAgent: c.req.header(WRITTEN_BY_HEADER) === AGENT_WRITER,
    });
    return c.json(item, 200);
  },
});

export const approveRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{contactId}/approve",
    operationId: "approveAngle",
    tags: TAGS,
    summary: "Approve a contact's angle, edited or not, and enrol them in its persona's campaign",
    request: { params: contactParamsSchema, body: body(approveSchema) },
    responses: {
      200: json("Approved; the enrolment has started.", decisionSchema),
      400: errorResponse("The body is not valid."),
      ...refusals(DRAFTS_APPROVE),
      404: errorResponse("No such angle, campaign, sequence or mailbox in this workspace."),
      409: errorResponse(
        "Already decided, the angle sells another offer than the campaign's (`review.angle_offer_differs`), the email was edited since you read it (`review.email_changed`), the address cannot be enrolled (`review.not_enrollable`), the contact is being emailed already from an earlier first email (`review.already_emailing`) or is in another running sequence (`sequence.already_enrolled`), another campaign holds the company (`campaign.company_claimed`), its domain is on the do-not-contact list, or no pool mailbox can send (`campaign.no_mailbox`).",
      ),
      422: errorResponse(
        "A flagged angle was not edited, an edited slot is unknown, the time zone is not known, the sequence needs slots the angle cannot fill, or no campaign targets the persona (`campaign.none_for_persona`).",
      ),
      503: errorResponse("The sequence could not be started just now; try again."),
    },
  }),
  handler: async (c) => {
    const context = await approveContextOf(c);
    const { contactId } = c.req.valid("param");
    const decision = await approveOne(
      context,
      { workspaceId: context.enrolling.workspaceId, userId: context.enrolling.userId },
      { contactId, ...c.req.valid("json") },
    );
    return c.json(decision, 200);
  },
});

export const rejectRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{contactId}/reject",
    operationId: "rejectAngle",
    tags: TAGS,
    summary: "Reject a contact's angle with a reason from the fixed list",
    request: { params: contactParamsSchema, body: body(rejectSchema) },
    responses: {
      200: json("Rejected.", decisionSchema),
      400: errorResponse("The body is not valid."),
      ...refusals(DRAFTS_APPROVE),
      404: notFound,
      409: errorResponse("Already decided (`review.already_reviewed`)."),
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const { contactId } = c.req.valid("param");
    const decision = await rejectAngle(context, context.member, {
      contactId,
      ...c.req.valid("json"),
    });
    return c.json(decision, 200);
  },
});

export const undoRejectRoute = defineRoute({
  permission: DRAFTS_APPROVE,
  route: createRoute({
    method: "post",
    path: "/{contactId}/reject/undo",
    operationId: "undoRejection",
    tags: TAGS,
    summary: "Undo your own rejection of a contact's angle, within REVIEW_UNDO_SECONDS",
    request: { params: contactParamsSchema, body: body(undoSchema) },
    responses: {
      200: json("Undone; the contact waits for review again.", undoneSchema),
      400: errorResponse("The body is not valid."),
      ...refusals(DRAFTS_APPROVE),
      404: errorResponse(
        "This contact's angle from that run is not rejected (`review.not_found`).",
      ),
      409: errorResponse(
        "Too late, or someone else rejected it: only the reviewer may undo, within REVIEW_UNDO_SECONDS (`review.undo_expired`).",
      ),
    },
  }),
  handler: async (c) => {
    const context = await reviewContextOf(c);
    const { contactId } = c.req.valid("param");
    const undone = await undoRejection(context, context.member, {
      contactId,
      runId: c.req.valid("json").runId,
    });
    return c.json(undone, 200);
  },
});
