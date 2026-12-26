// T-016: the ownership API end to end, in a workspace provisioned by a signed
// BuildBase webhook, with BuildBase deciding each caller's keys: visible
// resources (AC-F013-1), sharing (AC-F013-2), member-leave transfers
// (AC-F013-3) and private mailboxes (AC-F013-4).
import { RECENT_SIGNIN_FOR_SENSITIVE_MINUTES } from "@ce/core/constants";
import { MS_PER_MINUTE } from "@ce/core/time";
import type { FakeUser } from "@ce/testing/buildbase";
import { mailboxes } from "@ce/db";
import { seedWorkspace } from "@ce/testing/seed";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { deliver } from "../../../events/fixtures/messages.ts";
import { testRuntime } from "../../../events/fixtures/runtime.ts";
import { handlers } from "../../../events/handlers/index.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import {
  useWebhooksApi,
  workspaceRows,
} from "../../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { storedWorkspace } from "../../provisioning/index.ts";
import { auditOf, claim, rowsOf } from "../fixtures/ownership.ts";

const api = useWebhooksApi();

const KEYS = {
  admin: [
    "resources.read",
    "resources.share",
    "ownership.manage",
    "settings.read",
    "settings.update",
  ],
  editor: ["resources.read", "resources.share"],
  viewer: ["resources.read"],
};

async function team() {
  const tag = crypto.randomUUID();
  const seeded = seedWorkspace(api.fake, {
    name: `Team ${tag}`,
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
  const stored = await storedWorkspace(createEventRuntime(env).db, seeded.workspace._id);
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
  return { seeded, workspaceId: stored.workspaceId, admin, member, colleague, reviewer, as };
}

type Team = Awaited<ReturnType<typeof team>>;

async function listed(t: Team, user: FakeUser, type: string) {
  const response = await t.as(user, `/v1/resources?type=${type}`);
  expect(response.status).toBe(200);
  const body = await response.json<{ items: { id: string; access: string }[] }>();
  return body.items.map((item) => [item.id, item.access]);
}

const put = (scope: string) => ({ method: "PUT", body: JSON.stringify({ scope }) });

/** Runs the Worker's handlers on the workspace's member.role_changed events, as the queue would. */
async function consumeMemberEvents(t: Team) {
  const consumer = testRuntime(handlers);
  for (const row of (await workspaceRows(t.workspaceId)).events)
    if (row.type === "member.role_changed")
      await deliver(consumer.runtime, {
        id: row.id,
        type: row.type,
        version: row.version,
        occurredAt: row.occurredAt,
        workspaceId: row.workspaceId,
        subject: row.subject,
        actor: row.actor,
        correlationId: row.correlationId,
        causationId: row.causationId,
        payload: row.payload,
      });
}

describe("GET /v1/resources", () => {
  it("AC-F013-1 answers what each member may see of each resource", async () => {
    const t = await team();
    const privateBox = await claim(t.workspaceId, "mailbox", t.member._id, "personal");
    const teamBox = await claim(t.workspaceId, "mailbox", t.colleague._id, "shared");
    const persona = await claim(t.workspaceId, "persona", t.member._id, "personal");
    const sorted = (list: string[][]) => [...list].sort();

    expect(await listed(t, t.member, "mailbox")).toEqual(
      sorted([
        [privateBox.resourceId, "full"],
        [teamBox.resourceId, "full"],
      ]),
    );
    expect(await listed(t, t.colleague, "mailbox")).toEqual([[teamBox.resourceId, "full"]]);
    expect(await listed(t, t.reviewer, "mailbox")).toEqual([[teamBox.resourceId, "full"]]);
    expect(await listed(t, t.admin, "mailbox")).toEqual(
      sorted([
        [privateBox.resourceId, "metadata"],
        [teamBox.resourceId, "full"],
      ]),
    );
    expect(await listed(t, t.seeded.owner, "mailbox")).toEqual(
      sorted([
        [privateBox.resourceId, "metadata"],
        [teamBox.resourceId, "full"],
      ]),
    );
    expect(await listed(t, t.member, "persona")).toEqual([[persona.resourceId, "full"]]);
    expect(await listed(t, t.admin, "persona")).toEqual([]);
    expect((await t.as(t.member, "/v1/resources?type=thing")).status).toBe(400);
  });

  it("AC-F013-4 admins see private content only once the workspace setting allows it", async () => {
    const t = await team();
    const privateBox = await claim(t.workspaceId, "mailbox", t.member._id, "personal");
    expect(await listed(t, t.admin, "mailbox")).toEqual([[privateBox.resourceId, "metadata"]]);
    const changed = await t.as(t.admin, "/v1/settings/private_mailboxes", {
      method: "PUT",
      body: JSON.stringify({ value: { adminsCanReadContent: true }, version: 0 }),
    });
    expect(changed.status).toBe(200);
    expect(await listed(t, t.admin, "mailbox")).toEqual([[privateBox.resourceId, "audited"]]);
    expect(await listed(t, t.colleague, "mailbox")).toEqual([]);
  });
});

describe("PUT /v1/resources/{type}/{id}/scope", () => {
  it("AC-F013-2 the owner shares and un-shares in place; others cannot", async () => {
    const t = await team();
    const persona = await claim(t.workspaceId, "persona", t.member._id, "personal");
    const path = `/v1/resources/persona/${persona.resourceId}/scope`;

    expect((await t.as(t.colleague, path, put("shared"))).status).toBe(404);
    const reviewer = await t.as(t.reviewer, path, put("shared"));
    expect(reviewer.status).toBe(403);
    expect(await reviewer.json()).toMatchObject({
      error: { details: { permission: "resources.share" } },
    });

    const shared = await t.as(t.member, path, put("shared"));
    expect(shared.status).toBe(200);
    expect(await shared.json()).toEqual({
      resource: {
        type: "persona",
        id: persona.resourceId,
        scope: "shared",
        ownerId: t.member._id,
        state: "active",
      },
    });
    expect(await listed(t, t.colleague, "persona")).toEqual([[persona.resourceId, "full"]]);
    expect(await rowsOf(t.workspaceId)).toHaveLength(1);

    const notOwner = await t.as(t.admin, path, put("personal"));
    expect(notOwner.status).toBe(403);
    expect(await notOwner.json()).toMatchObject({ error: { code: "ownership.not_owner" } });
    expect((await t.as(t.member, path, put("personal"))).status).toBe(200);
    expect(await listed(t, t.colleague, "persona")).toEqual([]);
    expect((await t.as(t.member, path, put("instance"))).status).toBe(400);
  });
});

describe("member-leave transfers", () => {
  it("AC-F013-3 when a member leaves, an admin picks who receives their items; mailboxes await reconnection", async () => {
    const t = await team();
    const mailbox = await claim(t.workspaceId, "mailbox", t.member._id, "personal");
    const persona = await claim(t.workspaceId, "persona", t.member._id, "personal");
    const db = createEventRuntime(env).db;
    await db.batch([
      db.forWorkspace(t.workspaceId).insert(mailboxes, {
        id: mailbox.resourceId,
        address: "leaver@example.com",
        displayName: null,
        provider: "smtp",
        providerAppId: null,
        providerAppScope: null,
        connectedBy: t.member._id,
        connectedAt: Date.now(),
      }),
    ]);
    await api.send("workspace.member_removed", {
      workspace: t.seeded.workspace,
      userId: t.member._id,
      role: "editor",
    });
    await consumeMemberEvents(t);

    const pending = await t.as(t.admin, "/v1/ownership/transfers");
    expect(pending.status).toBe(200);
    const page = await pending.json<{
      items: { id: string; ownerId: string; state: string; label: string | null }[];
    }>();
    // CR-139: each item carries what the admin knows it by; a row that is gone has no label.
    expect(
      page.items.map((item) => [item.id, item.ownerId, item.state, item.label]).sort(),
    ).toEqual(
      [
        [mailbox.resourceId, t.member._id, "awaiting_transfer", "leaver@example.com"],
        [persona.resourceId, t.member._id, "awaiting_transfer", null],
      ].sort(),
    );
    expect(await listed(t, t.colleague, "persona")).toEqual([]);
    expect((await t.as(t.colleague, "/v1/ownership/transfers")).status).toBe(403);

    const body = (to: string, from = t.member._id) => ({
      method: "POST",
      body: JSON.stringify({ fromUserId: from, toUserId: to }),
    });
    expect((await t.as(t.admin, "/v1/ownership/transfers", body(t.member._id))).status).toBe(422);
    // CR-223: only someone in the workspace can own what is in it.
    const stranger = await t.as(t.admin, "/v1/ownership/transfers", body("f".repeat(24)));
    expect(stranger.status).toBe(422);
    const moved = await t.as(t.admin, "/v1/ownership/transfers", body(t.colleague._id));
    expect(moved.status).toBe(200);
    const answer = await moved.json<{
      items: { id: string; ownerId: string; state: string }[];
    }>();
    expect(answer.items.map((item) => [item.id, item.ownerId, item.state]).sort()).toEqual(
      [
        [mailbox.resourceId, t.colleague._id, "awaiting_reconnection"],
        [persona.resourceId, t.colleague._id, "active"],
      ].sort(),
    );
    expect(await listed(t, t.colleague, "persona")).toEqual([[persona.resourceId, "full"]]);
    expect((await auditOf(t.workspaceId)).map((row) => row.action)).toEqual(
      expect.arrayContaining(["ownership.awaiting_transfer", "ownership.transferred"]),
    );
    // Nothing is left to transfer.
    expect((await t.as(t.admin, "/v1/ownership/transfers", body(t.colleague._id))).status).toBe(
      404,
    );
  });

  it("CL-SEC-01 the transfer needs a recent sign-in", async () => {
    const t = await team();
    await claim(t.workspaceId, "persona", t.member._id, "personal");
    await api.send("workspace.member_removed", {
      workspace: t.seeded.workspace,
      userId: t.member._id,
      role: "editor",
    });
    await consumeMemberEvents(t);
    await t.as(t.admin, "/v1/ownership/transfers"); // signs the admin in
    api.clock.advance((RECENT_SIGNIN_FOR_SENSITIVE_MINUTES + 1) * MS_PER_MINUTE);
    const stale = await t.as(t.admin, "/v1/ownership/transfers", {
      method: "POST",
      body: JSON.stringify({ fromUserId: t.member._id, toUserId: t.colleague._id }),
    });
    expect(stale.status).toBe(403);
    expect(await stale.json()).toMatchObject({ error: { code: "auth.recent_sign_in_required" } });
    expect((await rowsOf(t.workspaceId))[0]?.state).toBe("awaiting_transfer");
  });
});
