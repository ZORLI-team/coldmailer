/**
 * `GET /v1/companies/{id}/timeline` (CR-131): who said what to whom at the
 * company, newest first, a page at a time; with removals and earlier
 * attribute values from the account history (CR-133). It reads as the account does:
 * `resources.read`, and only what came from mailboxes the reader may read
 * in full (their own and shared ones).
 */
import { ACCOUNT_TIMELINE_PAGE_SIZE } from "@ce/core/constants";
import { RESOURCES_READ } from "@ce/core/permissions";
import { COMMITMENT_KINDS, SCHEDULING_PROVIDERS } from "@ce/core/kinds";
import { jsonResponse, signInRefusals } from "../../../http/routes/platform/responses.ts";
import { createRoute, z } from "@hono/zod-openapi";
import { defineRoute } from "../../../http/registry.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import { timelineOf } from "../timeline.ts";
import { accountsOf } from "./context.ts";
import { accountParamsSchema } from "./schemas.ts";
import { nextCursorSchema, pagingQuery } from "../../../http/lists/index.ts";

const base = {
  key: z.string().openapi({ description: "Unique within the company's timeline." }),
  at: z.number().int().openapi({ description: "When it happened (Unix ms)." }),
  threadId: z.string().nullable().openapi({ description: "The conversation it belongs to." }),
  by: z.string().nullable().openapi({
    description:
      "Who: a member's or agent's id, `system` for what was read from mail, or the sender's address for a message. For a removal or a change, who made it.",
  }),
};

const entrySchema = z
  .discriminatedUnion("type", [
    z.object({
      ...base,
      type: z.literal("message"),
      messageId: z.string(),
      direction: z.enum(["inbound", "outbound"]),
      from: z.string(),
      to: z.array(z.string()),
      subject: z.string(),
      snippet: z.string().nullable().openapi({ description: "The start of its newest text." }),
    }),
    z.object({
      ...base,
      type: z.enum([
        "commitment_made",
        "commitment_kept",
        "commitment_dismissed",
        "commitment_removed",
      ]),
      kind: z.enum(COMMITMENT_KINDS),
      text: z.string(),
      to: z.string().nullable().openapi({ description: "To whom: a name or an address." }),
    }),
    z.object({
      ...base,
      type: z.enum(["note_added", "note_edited", "note_removed"]),
      noteId: z.string(),
      version: z
        .number()
        .int()
        .openapi({ description: "The version, or the last one when removed." }),
      text: z.string(),
    }),
    z.object({
      ...base,
      type: z.enum(["relationship_added", "relationship_removed"]),
      kind: z.enum(["introduced_by", "reports_to"]),
      person: z.string(),
      related: z.string(),
    }),
    z.object({
      ...base,
      type: z.enum(["introduction_added", "introduction_removed"]),
      name: z.string(),
      introducedBy: z.string(),
    }),
    z.object({
      ...base,
      type: z.enum(["meeting_booked", "meeting_cancelled"]),
      person: z.string().openapi({ description: "Who booked it: a name or an address." }),
      startsAt: z.number().int().nullable().openapi({ description: "When it starts (Unix ms)." }),
      provider: z.enum(SCHEDULING_PROVIDERS),
    }),
    z.object({
      ...base,
      type: z.literal("attribute_set"),
      attribute: z.object({ key: z.string(), title: z.string() }),
      on: z.string().openapi({ description: "The company's name, or the person's." }),
      value: z.string(),
      previous: z.string().nullable().openapi({
        description:
          "The value it replaced (CR-133); null when it was not set, or was set before values were kept.",
      }),
    }),
    z.object({
      ...base,
      type: z.literal("attribute_cleared"),
      attribute: z.object({ key: z.string(), title: z.string() }),
      on: z.string().openapi({ description: "The company's name, or the person's." }),
      previous: z.string().openapi({ description: "The value it held." }),
    }),
  ])
  .openapi("AccountTimelineEntry");

const timelineSchema = z
  .object({
    items: z.array(entrySchema).openapi({ description: "Newest first." }),
    next: z.string().nullable().openapi({
      description: "The same as `nextCursor`, which replaces it.",
      deprecated: true,
    }),
    nextCursor: nextCursorSchema.openapi({
      description: "Send as `cursor` for the next, older page; null on the last page.",
    }),
  })
  .openapi("AccountTimeline");

const querySchema = z.object(pagingQuery({ pageSize: ACCOUNT_TIMELINE_PAGE_SIZE }));

export const timelineRoute = defineRoute({
  permission: RESOURCES_READ,
  route: createRoute({
    method: "get",
    path: "/{id}/timeline",
    operationId: "getCompanyTimeline",
    tags: ["companies"],
    summary: "Who said what to whom at a company, newest first",
    description: `Messages (subject and the start of the text), commitments made, kept, dismissed or removed, notes with their versions and removal, introductions and relationships added or removed, meetings booked or cancelled, and attribute values set (each with the value it replaced) or cleared, across every thread and mailbox you may read in full; what was removed from a mailbox you may not read stays hidden. ${String(ACCOUNT_TIMELINE_PAGE_SIZE)} a page unless \`limit\` says otherwise.`,
    request: { params: accountParamsSchema, query: querySchema },
    responses: {
      200: jsonResponse("One page of the timeline.", timelineSchema),
      400: errorResponse("The cursor is not one a page gave (`account.timeline_cursor_invalid`)."),
      ...signInRefusals(RESOURCES_READ),
      404: errorResponse("No such company in this workspace (`company.not_found`)."),
    },
  }),
  handler: async (c) => {
    const { viewer, db, mailboxIds } = await accountsOf(c);
    const page = await timelineOf(db.forWorkspace(viewer.workspaceId), c.env.BLOBS, {
      companyId: c.req.valid("param").id,
      mailboxIds,
      ...c.req.valid("query"),
    });
    return c.json({ items: [...page.items], next: page.next, nextCursor: page.next }, 200);
  },
});
