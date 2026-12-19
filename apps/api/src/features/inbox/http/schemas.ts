/** Request and answer schemas of the inbox API (F-028). */
import { z } from "@hono/zod-openapi";
import { SEARCH_QUERY_MAX_CHARACTERS, SAVED_VIEW_NAME_MAX_CHARACTERS } from "@ce/core/constants";
import type { Row, SavedViewFilters, triageResults } from "@ce/db";
import { TRIAGE_INTENTS } from "../../triage/intents.ts";
import { INBOX_FILTERS } from "../counters.ts";
import { CURSOR_PATTERN, type InboxThreadRow } from "../list.ts";
import type { ThreadMessage } from "../thread.ts";
import { INBOX_VIEWS } from "../visible.ts";

const view = z.enum(INBOX_VIEWS).default("all").openapi({
  description:
    "My inbox (your mailboxes), Team (shared mailboxes) or All (everything you may see).",
});
const mailboxId = z
  .string()
  .regex(/^mbx_[0-9A-HJKMNP-TV-Z]{26}$/)
  .optional()
  .openapi({ description: "Only this mailbox." });
const filter = z.enum(INBOX_FILTERS).default("all").openapi({
  description: "`all`, `needs_reply`, `needs_review` (Needs a look) or one intent.",
});
const before = z.string().regex(CURSOR_PATTERN).optional().openapi({
  description: "The `next` of the previous page.",
});

const assigned = z.enum(["me"]).optional().openapi({
  description: "`me`: only the threads assigned to you (the counts leave this out).",
});

export const threadQuerySchema = z.object({ view, mailboxId, filter, assigned, before });
export const countsQuerySchema = z.object({ view, mailboxId });
export const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(SEARCH_QUERY_MAX_CHARACTERS).openapi({
    description:
      "Words to find in subjects, people and message text; `from:`, `to:`, `mailbox:` (id or address) and `company:` (id or domain) filter.",
    example: "pricing from:priya@copperleaf.co",
  }),
  view,
  mailboxId,
  filter,
  assigned,
  before,
});
export const threadParamsSchema = z.object({
  id: z.string().regex(/^thr_[0-9A-HJKMNP-TV-Z]{26}$/),
});

const threadSchema = z
  .object({
    id: z.string(),
    mailboxId: z.string(),
    subject: z.string(),
    participants: z.array(z.string()),
    contactId: z.string().nullable(),
    companyId: z.string().nullable(),
    lastActivityAt: z.number().int(),
    lastInboundAt: z.number().int().nullable(),
    lastDirection: z.enum(["inbound", "outbound"]).nullable(),
    messageCount: z.number().int(),
    intent: z.string().nullable(),
    triageStatus: z.enum(["completed", "needs_review"]).nullable(),
    needsReply: z.boolean(),
    assignedTo: z.string().nullable().openapi({
      description: "The member who works the thread, in a shared mailbox; null for nobody.",
    }),
  })
  .openapi("InboxThread");

export const threadPageSchema = z
  .object({ items: z.array(threadSchema), next: z.string().nullable() })
  .openapi("InboxThreadPage");

export const countsSchema = z
  .object({ counts: z.record(z.string(), z.number().int()) })
  .openapi("InboxCounts", { description: "Threads per filter, from the inbox's counters." });

const messageSchema = z
  .object({
    id: z.string(),
    direction: z.enum(["inbound", "outbound"]),
    from: z.string(),
    to: z.array(z.string()),
    cc: z.array(z.string()),
    subject: z.string(),
    sentAt: z.number().int().nullable(),
    text: z.string().nullable(),
  })
  .openapi("InboxMessage");

const triageSchema = z
  .object({
    messageId: z.string(),
    status: z.enum(["completed", "needs_review"]),
    intent: z.string().nullable(),
    confidence: z.number().nullable(),
    source: z.enum(["rules", "model", "person", "agent"]).nullable(),
    reviewReason: z.string().nullable(),
    summary: z.string().nullable(),
    questions: z.array(z.string()),
  })
  .openapi("InboxTriage");

export const threadViewSchema = z
  .object({
    thread: threadSchema,
    messages: z.array(messageSchema),
    triage: triageSchema.nullable(),
  })
  .openapi("InboxThreadView");

export const intentBodySchema = z
  .strictObject({
    intent: z.enum(TRIAGE_INTENTS).exclude(["bounce"]),
  })
  .openapi("InboxIntentPick");

export const intentAnswerSchema = z.object({ triage: triageSchema }).openapi("InboxIntentAnswer");

const filtersSchema = z
  .strictObject({
    view: z.enum(INBOX_VIEWS),
    mailboxId: z
      .string()
      .regex(/^mbx_[0-9A-HJKMNP-TV-Z]{26}$/)
      .nullable(),
    filter: z.enum(INBOX_FILTERS),
    query: z.string().trim().min(1).nullable(),
  })
  .openapi("InboxViewFilters");

export const viewParamsSchema = z.object({
  name: z.string().trim().min(1).max(SAVED_VIEW_NAME_MAX_CHARACTERS),
});
export const viewBodySchema = z.strictObject({ filters: filtersSchema });
const savedViewSchema = z
  .object({
    name: z.string(),
    filters: z.object({
      view: z.enum(INBOX_VIEWS),
      mailboxId: z.string().nullable(),
      filter: z.string(),
      query: z.string().nullable(),
    }),
    updatedAt: z.number().int(),
  })
  .openapi("InboxSavedView");
export const viewListSchema = z
  .object({ items: z.array(savedViewSchema) })
  .openapi("InboxSavedViews");
export const viewAnswerSchema = z.object({ view: savedViewSchema });
export const removedSchema = z.object({ removed: z.boolean() });

export const ticketSchema = z
  .object({
    ticket: z.string(),
    url: z.string().openapi({ description: "Open with a WebSocket, from the app's origin." }),
    expiresAt: z.number().int(),
  })
  .openapi("InboxLiveTicket");
export const liveQuerySchema = z.object({ ticket: z.string().regex(/^[0-9a-f]{48}$/) });

export function threadRecord(row: InboxThreadRow) {
  return {
    id: row.threadId,
    mailboxId: row.mailboxId,
    subject: row.subject,
    participants: row.participants,
    contactId: row.contactId,
    companyId: row.companyId,
    lastActivityAt: row.lastActivityAt,
    lastInboundAt: row.lastInboundAt,
    lastDirection: row.lastDirection,
    messageCount: row.messageCount,
    intent: row.intent,
    triageStatus: row.triageStatus,
    needsReply: row.needsReply,
    assignedTo: row.assignedTo,
  };
}

export function messageRecord({ row, text }: ThreadMessage) {
  return {
    id: row.id,
    direction: row.direction,
    from: row.fromAddress,
    to: row.addresses.to,
    cc: row.addresses.cc,
    subject: row.subject,
    sentAt: row.sentAt,
    text,
  };
}

export function triageRecord(row: Row<typeof triageResults>) {
  return {
    messageId: row.messageId,
    status: row.status,
    intent: row.intent,
    confidence: row.confidence,
    source: row.source,
    reviewReason: row.reviewReason,
    summary: row.summary,
    questions: row.details?.questions ?? [],
  };
}

export function viewRecord(row: { name: string; filters: SavedViewFilters; updatedAt: number }) {
  return { name: row.name, filters: row.filters, updatedAt: row.updatedAt };
}

export const assigneeBodySchema = z
  .strictObject({
    userId: z.string().min(1).max(64).nullable().openapi({
      description: "The member to assign (their BuildBase user id), or null for nobody.",
    }),
  })
  .openapi("ThreadAssigneeInput");

export const assigneeAnswerSchema = z
  .object({
    threadId: z.string(),
    assignedTo: z.string().nullable(),
    assignedAt: z.number().int().nullable(),
  })
  .openapi("ThreadAssignee");
