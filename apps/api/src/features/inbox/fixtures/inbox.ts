/**
 * The inbox's Workers test harness: a team workspace provisioned by a signed
 * BuildBase webhook (the real guards decide each caller's keys) and
 * mailboxes recorded in the ownership table. Threads: `threads.ts`. Fake
 * values only; no mail host is reached.
 */
import { newId, type Id } from "@ce/core/ids";
import { mailboxes, type ResourceScope } from "@ce/db";
import type { FakeUser } from "@ce/testing/buildbase";
import { seedWorkspace } from "@ce/testing/seed";
import { env } from "cloudflare:workers";
import { createEventRuntime } from "../../../events/runtime.ts";
import type { WebhooksApi } from "../../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { claimResource } from "../../../platform/ownership/index.ts";
import { storedWorkspace } from "../../../platform/provisioning/index.ts";

export const database = () => createEventRuntime(env).db;

/** The keys of docs/permissions.md the inbox's callers hold, by BuildBase role. */
const KEYS = {
  admin: [
    "threads.read_shared",
    "threads.label",
    "ownership.manage",
    "resources.read",
    "settings.update",
  ],
  editor: ["threads.read_shared", "threads.label", "resources.read"],
  viewer: ["threads.read_shared"],
};

export async function team(api: WebhooksApi) {
  const tag = crypto.randomUUID();
  const seeded = seedWorkspace(api.fake, {
    name: `Inbox ${tag}`,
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
      headers: {
        "Content-Type": "application/json",
        ...Object.fromEntries(new Headers(init.headers)),
      },
    });
  };
  const workspaceId: Id<"ws"> = stored.workspaceId;
  return { seeded, workspaceId, admin, member, colleague, reviewer, as };
}
export type Team = Awaited<ReturnType<typeof team>>;

/** A mailbox of `owner`'s, private (`personal`) or shared with the workspace. */
export async function mailboxOf(
  workspaceId: Id<"ws">,
  owner: FakeUser,
  scope: ResourceScope,
  address = `${owner.email.split("@")[0] ?? "me"}-${crypto.randomUUID().slice(0, 6)}@trybrightside.example`,
): Promise<{ id: Id<"mbx">; address: string }> {
  const id = newId("mbx");
  const db = database();
  await db.batch([
    db.forWorkspace(workspaceId).insert(mailboxes, {
      id,
      address,
      displayName: owner.name,
      provider: "smtp",
      providerAppId: null,
      providerAppScope: null,
      connectedBy: owner._id,
      connectedAt: Date.now(),
    }),
    claimResource(db, workspaceId, {
      resourceType: "mailbox",
      resourceId: id,
      ownerId: owner._id,
      scope,
    }),
  ]);
  return { id, address };
}

export const HOUR = 3_600_000;
export const T0 = Date.UTC(2026, 10, 2, 9);
