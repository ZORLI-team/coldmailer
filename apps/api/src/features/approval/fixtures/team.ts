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

export { mailboxOf } from "../../inbox/fixtures/inbox.ts";

const MEMBER = ["threads.read_shared", "threads.label", "resources.read", "drafts.approve"];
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

/** A thread in `mailboxId` with a draft waiting for approval at version 1. */
export async function waitingDraftIn(workspaceId: Id<"ws">, mailboxId: Id<"mbx">) {
  const db = database();
  const repository = db.forWorkspace(workspaceId);
  const threadId = newId("thr");
  const draftId = newId("drf");
  const messageId = newId("msg");
  const now = Date.now();
  await db.batch([
    repository.insert(threads, {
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
    }),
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
