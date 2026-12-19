/**
 * The drafts API's Workers test harness: a team workspace provisioned by a
 * signed BuildBase webhook, whose roles hold the keys of docs/permissions.md
 * (the real guards decide each caller's keys), mailboxes recorded in the
 * ownership table, and a draft waiting for approval written as drafting
 * writes it. Fake values only; nothing is sent.
 */
import { newId, type Id } from "@ce/core/ids";
import { draftVersions, drafts, threads } from "@ce/db";
import { seedWorkspace } from "@ce/testing/seed";
import type { FakeUser } from "@ce/testing/buildbase";
import type { WebhooksApi } from "../../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { storedWorkspace } from "../../../platform/provisioning/index.ts";
import { database } from "../../inbox/fixtures/inbox.ts";
import { consume, labelled, storedThread } from "../../inbox/fixtures/threads.ts";

export { mailboxOf } from "../../inbox/fixtures/inbox.ts";

const MEMBER = [
  "threads.read_shared",
  "threads.label",
  "resources.read",
  "drafts.approve",
  "mailboxes.send_shared",
];
const KEYS = {
  admin: [...MEMBER, "ownership.manage", "drafts.approve_shared"],
  editor: MEMBER,
  viewer: ["threads.read_shared", "drafts.approve", "drafts.approve_shared"],
};

export async function team(api: WebhooksApi) {
  const tag = crypto.randomUUID();
  const seeded = seedWorkspace(api.fake, {
    name: `Approval ${tag}`,
    owner: { email: `owner-${tag}@example.com` },
    members: [
      { email: `admin-${tag}@example.com`, role: "admin" },
      { email: `member-${tag}@example.com`, role: "editor" },
      { email: `colleague-${tag}@example.com`, role: "editor" },
      { email: `reviewer-${tag}@example.com`, role: "viewer" },
    ],
    permissions: KEYS,
  });
  await api.send("workspace.created", { workspace: seeded.workspace });
  const stored = await storedWorkspace(database(), seeded.workspace._id);
  if (stored === null) throw new Error("not provisioned");
  const [, admin, member, colleague, reviewer] = [...seeded.members.values()];
  if (!admin || !member || !colleague || !reviewer) throw new Error("seed failed");
  const sessions = new Map<string, string>();
  const as = async (user: FakeUser, path: string, init: RequestInit = {}) => {
    const session = sessions.get(user._id) ?? (await api.signIn(user)).sessionId;
    sessions.set(user._id, session);
    return api.call(path, session, {
      ...init,
      workspace: seeded.workspace._id,
      headers: { "Content-Type": "application/json" },
    });
  };
  const workspaceId: Id<"ws"> = stored.workspaceId;
  return { workspaceId, admin, member, colleague, reviewer, as };
}
export type Team = Awaited<ReturnType<typeof team>>;

export const BODY =
  "Hi Priya,\n\nYes, it works with QuickBooks Online.\n\nWould a short call work?";

/**
 * The prospect's labelled question in a stored thread, so a draft's context
 * can be built for it (an agent's text is checked against that context).
 */
async function storedQuestion(workspaceId: Id<"ws">, mailbox: { id: Id<"mbx">; address: string }) {
  const now = Date.now();
  const thread = await storedThread(workspaceId, mailbox, "Invoices", [
    {
      direction: "outbound",
      from: mailbox.address,
      to: "priya@copperleaf.example",
      at: now - 2,
      text: "Hello Priya",
    },
    {
      direction: "inbound",
      from: "priya@copperleaf.example",
      to: mailbox.address,
      at: now - 1,
      text: "Does it work with QuickBooks?",
    },
  ]);
  await consume([...thread.matched]);
  await labelled(workspaceId, thread, { intent: "interested", status: "completed" });
  const messageId = thread.messageIds.at(-1);
  if (messageId === undefined) throw new Error("no message stored");
  return { threadId: thread.threadId, messageId };
}

/**
 * A thread in the mailbox with a draft waiting for approval at version 1.
 * Given the mailbox with its address, the thread and the message it answers
 * are stored as the inbox stores them; given only its id, just the thread row.
 */
export async function waitingDraftIn(
  workspaceId: Id<"ws">,
  mailbox: Id<"mbx"> | { id: Id<"mbx">; address: string },
) {
  const db = database();
  const repository = db.forWorkspace(workspaceId);
  const mailboxId = typeof mailbox === "string" ? mailbox : mailbox.id;
  const stored = typeof mailbox === "string" ? null : await storedQuestion(workspaceId, mailbox);
  const threadId = stored?.threadId ?? newId("thr");
  const draftId = newId("drf");
  const messageId = stored?.messageId ?? newId("msg");
  const now = Date.now();
  const threadRow = repository.insert(threads, {
    id: threadId,
    mailboxId,
    originMessageId: newId("msg"),
    startedBy: "us",
    subject: "Invoices",
    subjectKey: "invoices",
    providerThreadId: null,
    contactId: null,
    companyId: null,
    lastMessageAt: now,
    lastInboundAt: now,
  });
  await db.batch([
    ...(stored === null ? [threadRow] : []),
    repository.insert(drafts, {
      id: draftId,
      threadId,
      mailboxId,
      messageId,
      basisAt: now,
      contactId: null,
      companyId: null,
      intent: "interested",
      replyMode: "full",
      status: "needs_approval",
      statusReason: null,
      version: 1,
      failedChecks: [],
      outdatedAt: null,
    }),
    repository.insert(draftVersions, {
      draftId,
      version: 1,
      attempt: 1,
      status: "passed",
      body: BODY,
      details: {
        language: "en",
        nextStep: "Book a short call",
        questions: [],
        claims: [],
        unanswerable: [],
        sources: {},
      },
      failedChecks: [],
      trims: [],
      instruction: null,
      provider: "workers-ai",
      model: "test-model",
      promptVersion: "drafting.reply.v1",
      requestedBy: "system",
    }),
  ]);
  return { threadId, draftId };
}
