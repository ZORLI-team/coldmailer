/**
 * The review queue API (F-041), registered as `/v1/review`: the queue
 * (best fit first), one contact's angle with its evidence, and approving
 * (with edits, then enrolling) or rejecting it with a reason, and undoing
 * one's own rejection within REVIEW_UNDO_SECONDS (CR-123). Reading
 * needs `resources.read`; deciding needs `drafts.approve`, as approving a
 * reply draft does (Reviewers approve too; docs/REFERENCE.md).
 */
import { createRoute } from "@hono/zod-openapi";
import { REVIEW_UNDO_SECONDS } from "@ce/core/constants";
import { DRAFTS_APPROVE, RESOURCES_READ } from "@ce/core/permissions";
import {
  jsonResponse,
  jsonBody,
  INVALID_BODY,
  signInRefusals,
} from "../../../http/routes/platform/responses.ts";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { AGENT_WRITER, WRITTEN_BY_HEADER } from "../../approval/written.ts";
import { reviewDetail } from "../detail.ts";
import { editFirstEmail } from "../edit.ts";
import { approveOne } from "../groups/approve-one.ts";
import { reviewQueue } from "../queue.ts";
import { rejectAngle, undoRejection } from "../reject.ts";
import { approveContextOf, reviewContextOf } from "./context.ts";
import { approveSchema, editEmailSchema, rejectSchema, undoSchema } from "./decision-schemas.ts";
import {
  contactParamsSchema,
  decisionSchema,
  itemQuerySchema,
  queuePageSchema,
  queueQuerySchema,
  reviewItemSchema,
  undoneSchema,
  QUEUE_FIELDS,
} from "./schemas.ts";
import { listRead } from "../../../http/lists/index.ts";
import { REVIEW } from "../store.ts";

const TAGS = ["review"];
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
      200: jsonResponse("A page of the queue.", queuePageSchema),
      ...signInRefusals(RESOURCES_READ),
    },
  }),
  handler: async (c) => {
    const { member, runtime } = await reviewContextOf(c);
    const read = listRead(REVIEW, c.req.valid("query"), QUEUE_FIELDS);
    return c.json(await reviewQueue(runtime.db, member, read), 200);
  },
});

export const getItemRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{contactId}",
    operationId: "getReviewItem",
    tags: TAGS,
    summary: "A contact's angle: the first email, its numbered claims and their sources",
    request: { params: contactParamsSchema, query: itemQuerySchema },
    responses: {
      200: jsonResponse("The angle, its evidence and the decision once made.", reviewItemSchema),
      ...signInRefusals(RESOURCES_READ),
      404: notFound,
    },
  }),
  handler: async (c) => {
    const { member, runtime, logger } = await reviewContextOf(c);
    const item = await reviewDetail(
      { runtime, logger },
      member,
      c.req.valid("param").contactId,
      c.req.valid("query"),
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
      "Changes the text of its slots (the parts written for this person); it still waits for a person to approve it, who is told it was edited. " +
      "Refused when a slot is left empty, the email is over the first-email limits, or it states a figure that is in none of its saved sources.",
    request: { params: contactParamsSchema, body: jsonBody(editEmailSchema) },
    responses: {
      200: jsonResponse("The review item with the new email.", reviewItemSchema),
      400: INVALID_BODY,
      ...signInRefusals(DRAFTS_APPROVE),
      404: notFound,
      409: errorResponse(
        "Already decided (`review.already_reviewed`), from an older research run (`review.angle_stale`), or changed since it was read (`review.email_changed`).",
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
    request: { params: contactParamsSchema, body: jsonBody(approveSchema) },
    responses: {
      200: jsonResponse("Approved; the enrolment has started.", decisionSchema),
      400: INVALID_BODY,
      ...signInRefusals(DRAFTS_APPROVE),
      404: errorResponse("No such angle, campaign, sequence or mailbox in this workspace."),
      409: errorResponse(
        "Already decided, the angle sells another offer than the campaign's (`review.angle_offer_differs`), the email was edited since you read it (`review.email_changed`), the address cannot be enrolled (`review.not_enrollable`), the contact is being emailed already from an earlier first email (`review.already_emailing`) or had this very email before (`review.already_sent`), is in another running sequence (`sequence.already_enrolled`), another campaign holds the company (`campaign.company_claimed`), its domain is on the do-not-contact list, or no pool mailbox can send (`campaign.no_mailbox`).",
      ),
      422: errorResponse(
        "A flagged angle was not edited, an edited slot is unknown, the email is too long or has too many links (`template.lint_failed`), the time zone is not known, the sequence needs slots the angle cannot fill, or no campaign targets the persona (`campaign.none_for_persona`).",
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
    request: { params: contactParamsSchema, body: jsonBody(rejectSchema) },
    responses: {
      200: jsonResponse("Rejected.", decisionSchema),
      400: INVALID_BODY,
      ...signInRefusals(DRAFTS_APPROVE),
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
    summary: `Undo your own rejection of a contact's angle, within ${String(REVIEW_UNDO_SECONDS)} seconds`,
    request: { params: contactParamsSchema, body: jsonBody(undoSchema) },
    responses: {
      200: jsonResponse("Undone; the contact waits for review again.", undoneSchema),
      400: INVALID_BODY,
      ...signInRefusals(DRAFTS_APPROVE),
      404: errorResponse(
        "This contact's angle from that run is not rejected (`review.not_found`).",
      ),
      409: errorResponse(
        `Too late, or someone else rejected it: only the reviewer may undo, within ${String(REVIEW_UNDO_SECONDS)} seconds (\`review.undo_expired\`).`,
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
