import BuildBase from "@buildbase/sdk";
import { createServerClient } from "@buildbase/sdk/server";
import { describe, expect, it } from "vitest";
import { MS_PER_SECOND } from "@ce/core/time";
import { createFakeBuildBase } from "../src/buildbase/index.ts";
import { FakeClock } from "../src/clock/index.ts";
import { seedWorkspace } from "../src/seed/index.ts";

function setup() {
  const clock = new FakeClock();
  const fake = createFakeBuildBase({ clock });
  const team = seedWorkspace(fake, {
    name: "Team",
    owner: { email: "admin@example.com" },
    members: [
      { email: "editor@example.com", role: "editor" },
      { email: "viewer@example.com", role: "viewer" },
    ],
    permissions: { editor: ["app:drafts:approve"], viewer: [] },
  });
  const outsider = fake.addUser({ email: "outsider@example.com" });
  const sdk = BuildBase({ serverUrl: fake.baseUrl, orgId: fake.config.orgId, fetch: fake.fetch });
  const editor = team.members.get("editor@example.com");
  const viewer = team.members.get("viewer@example.com");
  if (!editor || !viewer) throw new Error("seed failed");
  return { clock, fake, team, editor, viewer, outsider, sdk };
}

describe("fake BuildBase workspaces and permissions", () => {
  it("answers the SDK's permission checks from roles and custom permissions", async () => {
    const { fake, team, editor, viewer, outsider, sdk } = setup();
    const id = team.workspace._id;
    const service = sdk.withSession(fake.signIn(team.owner._id));

    expect(await service.permissions.check(id, editor._id, "app:drafts:approve")).toBe(true);
    expect(await service.permissions.check(id, viewer._id, "app:drafts:approve")).toBe(false);
    expect(await service.permissions.check(id, team.owner._id, "app:drafts:approve")).toBe(true);
    expect(await service.permissions.check(id, outsider._id, "workspace:settings:view")).toBe(
      false,
    );
    const resolved = await service.permissions.resolve(id, viewer._id);
    expect([...resolved].every((key) => key.startsWith("workspace:"))).toBe(true);
  });

  it("lists members, and hides a workspace from someone outside it", async () => {
    const { fake, team, outsider, sdk } = setup();
    const member = sdk.withSession(fake.signIn(team.owner._id));
    const users = await member.users.list(team.workspace._id);
    expect(users.map((u) => u.role).sort()).toEqual(["admin", "editor", "viewer"]);

    const stranger = sdk.withSession(fake.signIn(outsider._id));
    expect(await stranger.workspace.list()).toEqual([]);
    await expect(stranger.workspace.get(team.workspace._id)).rejects.toMatchObject({
      status: 403,
    });
  });

  it("records notifications sent to one member or to the whole workspace", async () => {
    const { fake, team, editor, sdk } = setup();
    const client = sdk.withSession(fake.signIn(team.owner._id));

    const one = await client.notification.send(team.workspace._id, "reply.received", editor._id, {
      message: "A reply arrived",
    });
    const all = await client.notification.send(team.workspace._id, "domain.failed");
    expect(one).toMatchObject({ sent: true, notifiedCount: 1 });
    expect(all).toMatchObject({ sent: true, notifiedCount: 3 });
    expect(fake.state.notifications.map((n) => [n.event, n.recipients.length])).toEqual([
      ["reply.received", 1],
      ["domain.failed", 3],
    ]);
  });
});

describe("fake BuildBase credits", () => {
  it("reserves, settles and releases credits with the SDK", async () => {
    const { fake, team, sdk } = setup();
    const id = team.workspace._id;
    const client = sdk.withSession(fake.signIn(team.owner._id));
    const start = fake.config.startingCredits;

    const hold = await client.credits.reserve(id, { amount: 10, idempotencyKey: "gen-1" });
    expect(hold).toMatchObject({ amount: 10, status: "held", available: start - 10, held: 10 });
    const again = await client.credits.reserve(id, { amount: 10, idempotencyKey: "gen-1" });
    expect(again).toMatchObject({ holdId: hold.holdId, replayed: true });

    const settled = await client.credits.settle(id, hold.holdId, { amount: 4 });
    expect(settled).toMatchObject({ settled: 4, returned: 6, balanceAfter: start - 4 });
    await expect(client.credits.settle(id, hold.holdId, { amount: 4 })).rejects.toMatchObject({
      code: "HOLD_NOT_OPEN",
    });

    const second = await client.credits.reserve(id, { amount: 5 });
    const released = await client.credits.release(id, second.holdId);
    expect(released).toMatchObject({ returned: 5, balanceAfter: start - 4 });
    expect(await client.credits.getBalance(id)).toMatchObject({ available: start - 4, held: 0 });
  });

  it("refuses a reserve beyond the balance, and gives back a hold that expires", async () => {
    const { clock, fake, team, sdk } = setup();
    const id = team.workspace._id;
    const client = sdk.withSession(fake.signIn(team.owner._id));
    const start = fake.config.startingCredits;

    await expect(client.credits.reserve(id, { amount: start + 1 })).rejects.toMatchObject({
      code: "INSUFFICIENT_CREDITS",
    });
    const hold = await client.credits.reserve(id, { amount: 7, ttlSeconds: 60 });
    clock.advance(60 * MS_PER_SECOND);
    expect(await client.credits.getBalance(id)).toMatchObject({ available: start, held: 0 });
    await expect(client.credits.release(id, hold.holdId)).rejects.toMatchObject({
      code: "HOLD_NOT_OPEN",
    });
    await expect(client.credits.release(id, "unknown")).rejects.toMatchObject({
      code: "HOLD_NOT_FOUND",
    });
  });
});

describe("fake BuildBase collections", () => {
  it("serves collection records to the server content client with the org API token", async () => {
    const { fake } = setup();
    fake.setCollection("persona-templates", [{ title: "Founder-led SaaS" }, { title: "Agency" }]);
    const content = createServerClient({
      serverUrl: fake.baseUrl,
      apiToken: fake.config.apiToken,
      fetch: fake.fetch,
      cache: false,
    });

    const records = await content.collections.data<{ title: string }>("persona-templates");
    expect(records.map((record) => record.data.title)).toEqual(["Founder-led SaaS", "Agency"]);
    const list = await content.collections.list();
    expect(list.docs.map((doc) => doc.slug)).toEqual(["persona-templates"]);

    const wrong = createServerClient({
      serverUrl: fake.baseUrl,
      apiToken: `${fake.config.orgId}:wrong`,
      fetch: fake.fetch,
      cache: false,
    });
    await expect(wrong.collections.data("persona-templates")).rejects.toMatchObject({
      status: 401,
    });
  });
});
