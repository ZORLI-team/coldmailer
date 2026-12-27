/**
 * The workspace at a glance (T-088, CR-110): the mailboxes the person may
 * see, the inbox's counts per filter, and the review queue of researched
 * contacts, read-only, through the same routes the app's screens read, so
 * an agent sees exactly what the person sees.
 */
import { idPattern } from "@ce/core/ids";
import { z } from "zod";
import { INBOX_VIEWS } from "../../features/inbox/index.ts";
import { QUEUE_FIELDS } from "../../features/review/http/schemas.ts";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { pageFields, pageQuery } from "./page.ts";

const PERSONA_ID = idPattern("prs");
const MAILBOX_ID = idPattern("mbx");

export const listMailboxesTool = defineOutreachTool({
  name: "list_mailboxes",
  title: "List mailboxes",
  description:
    "Lists the mailboxes you may see: the ones you connected and the workspace's shared ones, with their address, provider and status. Use a mailbox's id to filter list_threads or get_inbox_counts.",
  access: "read",
  input: z.object({ workspaceId: workspaceField }),
  run: (_input, api) => api.get("/v1/mailboxes"),
});

export const getInboxCountsTool = defineOutreachTool({
  name: "get_inbox_counts",
  title: "Count inbox threads",
  description:
    "Counts the unified inbox's threads per filter (needs reply, needs review and each reply intent), for the mailboxes you may read.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    view: z
      .enum(INBOX_VIEWS)
      .optional()
      .describe("mine (your mailboxes), team (shared mailboxes) or all (the default)."),
    mailboxId: z.string().regex(MAILBOX_ID).optional().describe("Only this mailbox."),
  }),
  run: ({ view, mailboxId }, api) => api.get("/v1/threads/counts", { view, mailboxId }),
});

export const listReviewQueueTool = defineOutreachTool({
  name: "list_review_queue",
  title: "List the review queue",
  description:
    "Lists researched contacts waiting for a person to review their first email (the angle), best-fitting companies first. Reading only: a person approves or rejects them in the app.",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    personaId: z.string().regex(PERSONA_ID).optional().describe("Only this persona's contacts."),
    ...pageFields(QUEUE_FIELDS),
  }),
  run: ({ personaId, ...page }, api) => api.get("/v1/review", { personaId, ...pageQuery(page) }),
});
