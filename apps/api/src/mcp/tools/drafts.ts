/**
 * Reply drafts (F-049's story: "draft replies or queue sends for approval").
 * An agent reads a thread's draft, has it rewritten, or writes the reply
 * itself, and the reply then waits for a person's approval (AC-F049-3).
 *
 * Send tools respect the workspace's autonomy level (docs/REFERENCE.md,
 * Approval). Every workspace is Assisted today: every reply waits for
 * approval by the people the mailbox rules name (Autopilot on allowed
 * intents is not built; F-050 gates it per plan, and it would send only
 * drafts that passed every check, never one an agent wrote). So no tool
 * approves, undoes, sends or schedules a reply: the agent queues it, and a
 * person approves it in the app, where the undo window applies as always.
 */
import { DRAFT_BODY_MAX_CHARACTERS, DRAFT_INSTRUCTION_MAX_CHARACTERS } from "@ce/core/constants";
import { z } from "zod";
import type { WorkspaceApi } from "../workspace-api.ts";
import { defineOutreachTool, workspaceField } from "./define.ts";
import { APP_PATHS, linked } from "./links.ts";

/** The only autonomy level a workspace has today; see the note above. */
export const WORKSPACE_AUTONOMY = "assisted";

const DRAFT_ID = /^drf_[0-9A-HJKMNP-TV-Z]{26}$/;
const THREAD_ID = /^thr_[0-9A-HJKMNP-TV-Z]{26}$/;

/** A draft tool's answer, waiting for a person, with the thread where they approve it (T-089). */
function waiting(answer: Record<string, unknown>, api: WorkspaceApi): Record<string, unknown> {
  const draft = answer["draft"];
  const threadId =
    typeof draft === "object" && draft !== null && "threadId" in draft ? draft.threadId : null;
  const path = typeof threadId === "string" ? APP_PATHS.thread(threadId) : APP_PATHS.inbox;
  return linked(
    { ...answer, autonomy: WORKSPACE_AUTONOMY, waitsForApproval: true },
    api.appUrl(path),
  );
}

const draftId = z.string().regex(DRAFT_ID).describe("The draft's id.");
const version = z
  .number()
  .int()
  .positive()
  .describe("The draft's version you read; if it changed since, read it again.");

export const getThreadDraftTool = defineOutreachTool({
  name: "get_thread_draft",
  title: "Read a thread's reply draft",
  description:
    "Reads the newest reply draft of a thread: its text, status, checks, and whether you may approve it in the app.",
  access: "read",
  input: z.object({ workspaceId: workspaceField, threadId: z.string().regex(THREAD_ID) }),
  run: ({ threadId }, api) => api.get("/v1/drafts", { threadId }),
});

export const listWaitingDraftsTool = defineOutreachTool({
  name: "list_waiting_drafts",
  title: "List drafts waiting for approval",
  description:
    "Lists the reply drafts waiting for approval in the workspace's shared mailboxes (for owners, admins and reviewers).",
  access: "read",
  input: z.object({
    workspaceId: workspaceField,
    before: z.number().int().nonnegative().optional().describe("The `next` of the previous page."),
  }),
  run: ({ before }, api) => api.get("/v1/drafts/waiting", { before }),
});

export const rewriteDraftTool = defineOutreachTool({
  name: "rewrite_draft",
  title: "Rewrite a reply draft",
  description:
    "Has a reply draft written again following your instruction. The new version passes the same checks and still waits for a person's approval; nothing is sent.",
  access: "write",
  input: z.object({
    workspaceId: workspaceField,
    draftId,
    version,
    instruction: z.string().trim().min(1).max(DRAFT_INSTRUCTION_MAX_CHARACTERS),
  }),
  run: async ({ draftId: id, version: seen, instruction }, api) =>
    waiting(
      await api.send("POST", `/v1/drafts/${id}/rewrite`, { version: seen, instruction }),
      api,
    ),
});

export const queueReplyTool = defineOutreachTool({
  name: "queue_reply_for_approval",
  title: "Queue a reply for approval",
  description:
    "Sets the text of a thread's reply draft and queues it for approval. The workspace's autonomy level decides who approves; an agent never approves or sends: a person approves it in the app, and only then is it sent.",
  access: "write",
  input: z.object({
    workspaceId: workspaceField,
    draftId,
    version,
    body: z.string().min(1).max(DRAFT_BODY_MAX_CHARACTERS).describe("The reply's text."),
  }),
  run: async ({ draftId: id, version: seen, body }, api) => {
    return waiting(await api.send("PUT", `/v1/drafts/${id}/body`, { version: seen, body }), api);
  },
});

export const createReplyDraftTool = defineOutreachTool({
  name: "create_reply_draft",
  title: "Create a reply draft",
  description:
    "Creates the reply draft of a thread that has none, answering the prospect's newest message: give `body` to write the reply yourself, or leave it out to have it drafted (following `instruction` when you give one, with the same checks as any draft). The draft waits for a person's approval in the app; nothing is sent. A thread with an open draft answers a conflict: read it with get_thread_draft and change it with rewrite_draft or queue_reply_for_approval.",
  access: "write",
  input: z
    .object({
      workspaceId: workspaceField,
      threadId: z.string().regex(THREAD_ID),
      body: z
        .string()
        .min(1)
        .max(DRAFT_BODY_MAX_CHARACTERS)
        .optional()
        .describe("The reply's text, without a signature (it is added when sent)."),
      instruction: z
        .string()
        .trim()
        .min(1)
        .max(DRAFT_INSTRUCTION_MAX_CHARACTERS)
        .optional()
        .describe("Without body: what the drafted reply should do."),
    })
    .refine((input) => input.body === undefined || input.instruction === undefined, {
      message: "Give body or instruction, not both.",
    }),
  run: async ({ threadId, body, instruction }, api) => {
    return waiting(
      await api.send("POST", `/v1/threads/${threadId}/draft`, { body, instruction }),
      api,
    );
  },
});
