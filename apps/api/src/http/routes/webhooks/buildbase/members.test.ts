// T-015: BuildBase's membership webhooks become member.role_changed (version 2)
// in the workspace they belong to (F-012).
import { getEvent } from "@ce/core/events";
import { seedWorkspace } from "@ce/testing/seed";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../../../events/runtime.ts";
import { storedWorkspace } from "../../../../platform/provisioning/index.ts";
import { errorOf } from "../../../fixtures/http.ts";
import { useWebhooksApi, workspaceRows } from "./fixtures/webhooks-api.ts";

const api = useWebhooksApi();

async function provisionedTeam() {
  const seeded = seedWorkspace(api.fake, {
    name: `Team ${crypto.randomUUID()}`,
    owner: { email: `owner-${crypto.randomUUID()}@example.com` },
  });
  const member = api.fake.addUser({ email: `member-${crypto.randomUUID()}@example.com` });
  await api.send("workspace.created", { workspace: seeded.workspace });
  const stored = await storedWorkspace(createEventRuntime(env).db, seeded.workspace._id);
  if (stored === null) throw new Error("not provisioned");
  return { workspace: seeded.workspace, member, workspaceId: stored.workspaceId };
}

async function memberEvents(workspaceId: Parameters<typeof workspaceRows>[0]) {
  const { events } = await workspaceRows(workspaceId);
  return events
    .filter((row) => row.type === "member.role_changed")
    .map((row) => ({ version: row.version, subject: row.subject, payload: row.payload }));
}

describe("membership webhooks", () => {
  it("a member added, changed and removed in BuildBase is announced in our workspace", async () => {
    const { workspace, member, workspaceId } = await provisionedTeam();
    const added = await api.send("workspace.member_added", {
      workspace,
      targetUser: member,
      role: "editor",
    });
    expect(await added.json()).toEqual({ received: true, outcome: "member_changed" });
    await api.send("workspace.member_role_changed", {
      workspaceId: workspace._id,
      userId: member._id,
      previousRole: "editor",
      newRole: "admin",
    });
    await api.send("workspace.member_removed", {
      workspace,
      userId: member._id,
      role: "admin",
    });

    const subject = `member:${member._id}`;
    expect(await memberEvents(workspaceId)).toEqual([
      {
        version: 2,
        subject,
        payload: { userId: member._id, change: "joined", role: "editor", previousRole: null },
      },
      {
        version: 2,
        subject,
        payload: {
          userId: member._id,
          change: "role_changed",
          role: "admin",
          previousRole: "editor",
        },
      },
      {
        version: 2,
        subject,
        payload: { userId: member._id, change: "left", role: null, previousRole: "admin" },
      },
    ]);
    for (const { payload } of await memberEvents(workspaceId))
      expect(getEvent("member.role_changed", 2).schema.safeParse(payload).success).toBe(true);
  });

  it("CL-EVENT-03 a membership delivery sent again is handled once", async () => {
    const { workspace, member, workspaceId } = await provisionedTeam();
    const signed = await api.sign("workspace.member_added", {
      workspace,
      targetUser: member,
      role: "viewer",
    });
    await api.deliver(signed);
    expect(await (await api.deliver(signed)).json()).toMatchObject({ outcome: "duplicate" });
    expect(await memberEvents(workspaceId)).toHaveLength(1);
  });

  it("ignores a role change to the same role, and members of workspaces we do not run", async () => {
    const { workspace, member, workspaceId } = await provisionedTeam();
    const same = await api.send("workspace.member_role_changed", {
      workspace,
      userId: member._id,
      previousRole: "editor",
      newRole: "editor",
    });
    expect(await same.json()).toMatchObject({ outcome: "unchanged" });
    const elsewhere = await api.send("workspace.member_added", {
      workspaceId: "c".repeat(24),
      userId: member._id,
      role: "editor",
    });
    expect(await elsewhere.json()).toMatchObject({ outcome: "ignored" });
    await api.send("workspace.deleted", { workspace });
    const afterArchive = await api.send("workspace.member_added", {
      workspace,
      userId: member._id,
      role: "editor",
    });
    expect(await afterArchive.json()).toMatchObject({ outcome: "ignored" });
    expect(await memberEvents(workspaceId)).toEqual([]);
  });

  it("answers 400 when a membership delivery names no member or role", async () => {
    const { workspace, member } = await provisionedTeam();
    for (const data of [
      { workspace, role: "editor" },
      { workspace, userId: member._id },
      { workspace, userId: "not-a-buildbase-id", role: "editor" },
    ]) {
      const response = await api.send("workspace.member_added", data);
      expect(response.status).toBe(400);
      expect((await errorOf(response)).code).toBe("webhook.invalid_payload");
    }
  });
});
