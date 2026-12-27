/**
 * Finding threads (F-049's story: "find threads"): the unified inbox's list,
 * search and one thread, read-only, as the person sees them in the app
 * (F-028): only mailboxes they may read, and a private mailbox's text only
 * for its owner.
 */
import { idPattern } from "@ce/core/ids";
import { z } from "zod";
import { INBOX_FILTERS, INBOX_VIEWS } from "../../features/inbox/index.ts";
import { THREAD_FIELDS } from "../../features/inbox/http/schemas.ts";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { pageFields, pageQuery } from "./page.ts";

const THREAD_ID = idPattern("thr");
const MAILBOX_ID = idPattern("mbx");

const listFields = {
  workspaceId: workspaceField,
  view: z
    .enum(INBOX_VIEWS)
    .optional()
    .describe("mine (your mailboxes), team (shared mailboxes) or all (the default)."),
  filter: z
    .enum(INBOX_FILTERS)
    .optional()
    .describe("all (the default), needs_reply, needs_review or one reply intent."),
  mailboxId: z.string().regex(MAILBOX_ID).optional().describe("Only this mailbox."),
  ...pageFields(THREAD_FIELDS),
};

/** The inbox's own query parameters of a tool's input (the workspace travels as a header). */
function inboxQuery(input: {
  view?: string;
  filter?: string;
  mailboxId?: string;
  cursor?: string;
  limit?: number;
  fields?: string;
}) {
  const { view, filter, mailboxId } = input;
  return { view, filter, mailboxId, ...pageQuery(input) };
}

export const listThreadsTool = defineOutreachTool({
  name: "list_threads",
  title: "List inbox threads",
  description:
    "Lists the threads of the unified inbox you may read, newest first, one page at a time.",
  access: "read",
  input: z.object(listFields),
  run: (input, api) => api.get("/v1/threads", inboxQuery(input)),
});

export const searchThreadsTool = defineOutreachTool({
  name: "search_threads",
  title: "Search inbox threads",
  description:
    "Finds threads by words in subjects, people and message text. Operators: from:, to:, mailbox: (id or address), company: (id or domain).",
  access: "read",
  input: z.object({ ...listFields, q: z.string().trim().min(1).describe("What to find.") }),
  run: (input, api) => api.get("/v1/search", { ...inboxQuery(input), q: input.q }),
});

export const getThreadTool = defineOutreachTool({
  name: "get_thread",
  title: "Read a thread",
  description: "Reads one thread with its messages, its reply intent and who it is assigned to.",
  access: "read",
  input: z.object({ workspaceId: workspaceField, threadId: z.string().regex(THREAD_ID) }),
  run: ({ threadId }, api) => api.get(`/v1/threads/${threadId}`),
});
