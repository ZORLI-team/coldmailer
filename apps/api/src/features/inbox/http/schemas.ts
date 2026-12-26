/** Request and answer schemas of the inbox API (F-028). */
import { z } from "@hono/zod-openapi";
import { SEARCH_QUERY_MAX_CHARACTERS, SAVED_VIEW_NAME_MAX_CHARACTERS } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import {
  inboxThreads,
  type Row,
  type SavedViewFilters,
  type ScopedRepository,
  type triageResults,
} from "@ce/db";
import { TRIAGE_INTENTS } from "../../triage/intents.ts";
import { INBOX_FILTERS } from "../counters.ts";
import { THREADS, type InboxThreadRow, type ThreadPage } from "../list.ts";
import { REPLY_STATES, replyStates, type ReplyState } from "../reply-states.ts";
import type { ThreadMessage } from "../thread.ts";
import { INBOX_VIEWS } from "../visible.ts";
import { listAnswer, listQuery, itemFields, type ListRead } from "../../../http/lists/index.ts";

const view = z.enum(INBOX_VIEWS).default("all").openapi({
  description:
    "My inbox (your mailboxes), Team (shared mailboxes) or All (everything you may see).",
});
const mailboxId = z
  .string()
  .regex(idPattern("mbx"))
  .optional()
  .openapi({ description: "Only this mailbox." });
const filter = z.enum(INBOX_FILTERS).default("all").openapi({
  description: "`all`, `needs_reply`, `needs_review` (Needs a look) or one intent.",
});
const assigned = z.enum(["me"]).optional().openapi({
  description: "`me`: only the threads assigned to you (the counts leave this out).",
});

export const countsQuerySchema = z.object({ view, mailboxId });
export const threadParamsSchema = z.object({
  id: z.string().regex(idPattern("thr")),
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
    reply: z.enum(REPLY_STATES).nullable().openapi({
      description:
        "In a list: where the answer stands (CR-204): `with_agent`, `needs_approval`, `needs_input` or `sending`; null when there is none.",
    }),
  })
  .openapi("InboxThread");

export const threadPageSchema = listAnswer("InboxThreadPage", threadSchema, z.string());

export const THREAD_FIELDS = itemFields(threadSchema, {
  table: inboxThreads,
  columns: { id: ["threadId"], reply: [] },
});
export const threadQuerySchema = z.object({
  view,
  mailboxId,
  filter,
  assigned,
  ...listQuery(THREADS, THREAD_FIELDS),
});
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
  ...listQuery(THREADS, THREAD_FIELDS),
});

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
    mailboxId: z.string().regex(idPattern("mbx")).nullable(),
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

export function threadRecord(row: InboxThreadRow, reply: ReplyState | null = null) {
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
    reply,
  };
}

/** A page of threads as it is answered, each with where its answer stands (CR-204). */
export async function threadPageRecord(
  workspace: ScopedRepository,
  { rows, ...next }: ThreadPage,
  read: Pick<ListRead, "wants" | "trim">,
) {
  const states = await replyStates(
    workspace,
    read.wants("reply") ? rows.map(({ threadId }) => threadId) : [],
  );
  return {
    items: read.trim(rows.map((row) => threadRecord(row, states.get(row.threadId) ?? null))),
    ...next,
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
