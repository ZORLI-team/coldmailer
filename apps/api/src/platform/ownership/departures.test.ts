// T-016: when a member leaves, everything they own waits for a new owner and
// their mailboxes are disconnected (AC-F013-3), once per event, through the
// Worker's handler registry.
import { newId } from "@ce/core/ids";
import { env } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../events/fixtures/database.ts";
import { deliver } from "../../events/fixtures/messages.ts";
import { testRuntime } from "../../events/fixtures/runtime.ts";
import { handlers } from "../../events/handlers/index.ts";
import { DEPARTURES_HANDLER } from "./departures.ts";
import { auditOf, claim, memberChanged, rowsOf, userId } from "./fixtures/ownership.ts";

beforeAll(() => migrate(env.DB));

const states = async (ws: Parameters<typeof rowsOf>[0]) =>
  Object.fromEntries((await rowsOf(ws)).map((row) => [row.resourceId, [row.ownerId, row.state]]));

describe("member.role_changed", () => {
  it("AC-F013-3 a member who left has their items wait for a new owner, mailboxes disconnected", async () => {
    expect(handlers.handlersFor("member.role_changed").map((each) => each.name)).toContain(
      DEPARTURES_HANDLER,
    );
    const ws = newId("ws");
    const [leaver, colleague] = [userId(), userId()];
    const mailbox = await claim(ws, "mailbox", leaver, "personal");
    const sharedMailbox = await claim(ws, "mailbox", leaver, "shared");
    const persona = await claim(ws, "persona", leaver, "personal");
    const kept = await claim(ws, "offer", colleague, "personal");

    const consumer = testRuntime(handlers);
    const event = memberChanged(ws, leaver, "left");
    expect(await deliver(consumer.runtime, event)).toMatchObject({ acked: true });
    expect(await states(ws)).toEqual({
      [mailbox.resourceId]: [leaver, "awaiting_transfer"],
      [sharedMailbox.resourceId]: [leaver, "awaiting_transfer"],
      [persona.resourceId]: [leaver, "awaiting_transfer"],
      [kept.resourceId]: [colleague, "active"],
    });
    expect((await auditOf(ws)).map((row) => [row.action, row.subject, row.correlationId])).toEqual([
      ["ownership.awaiting_transfer", `member:${leaver}`, event.correlationId],
    ]);
  });

  it("CL-EVENT-03 handles a redelivered departure once", async () => {
    const ws = newId("ws");
    const leaver = userId();
    await claim(ws, "persona", leaver, "personal");
    const consumer = testRuntime(handlers);
    const event = memberChanged(ws, leaver, "left");
    await deliver(consumer.runtime, event);
    expect(await deliver(consumer.runtime, event)).toMatchObject({ acked: true });
    expect(await auditOf(ws)).toHaveLength(1);
  });

  it("AC-F013-3 a member who comes back before the transfer takes their items back", async () => {
    const ws = newId("ws");
    const member = userId();
    const mailbox = await claim(ws, "mailbox", member, "personal");
    const persona = await claim(ws, "persona", member, "personal");
    const consumer = testRuntime(handlers);
    await deliver(consumer.runtime, memberChanged(ws, member, "left"));
    await deliver(consumer.runtime, memberChanged(ws, member, "joined"));
    expect(await states(ws)).toEqual({
      [mailbox.resourceId]: [member, "awaiting_reconnection"],
      [persona.resourceId]: [member, "active"],
    });
  });

  it("changes nothing for a role change, or for version 1", async () => {
    const ws = newId("ws");
    const member = userId();
    const persona = await claim(ws, "persona", member, "personal");
    const consumer = testRuntime(handlers);
    await deliver(consumer.runtime, memberChanged(ws, member, "role_changed"));
    await deliver(consumer.runtime, {
      ...memberChanged(ws, member, "left"),
      version: 1,
      payload: { userId: newId("usr"), role: "admin", previousRole: null },
    });
    expect(await states(ws)).toEqual({ [persona.resourceId]: [member, "active"] });
    expect(await auditOf(ws)).toEqual([]);
  });
});
