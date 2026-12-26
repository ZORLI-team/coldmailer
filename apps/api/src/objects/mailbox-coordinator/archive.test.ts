// T-022 step 4: an archived workspace's coordinators stop refreshing tokens
// and checking health. Each refresh asks isWorkspaceActive first, and
// workspace.archived stops every coordinator the mailbox feature lists
// (AC-F012-2, CR-027), once per event (CL-EVENT-03), carrying the event's
// correlation and causation ids (CL-EVENT-04).
import { createEvent, getEvent } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { MS_PER_HOUR } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { deliver } from "../../events/fixtures/messages.ts";
import { testRuntime } from "../../events/fixtures/runtime.ts";
import { handlers } from "../../events/handlers/index.ts";
import { ARCHIVED_HANDLER, workspaceMailboxes } from "./archive.ts";
import {
  clock,
  connect,
  eventsOf,
  fireAlarm,
  provisionedWorkspace,
  providerApp,
  refresher,
  useCoordinator,
} from "./fixtures/coordinator.ts";

useCoordinator();

function archived(workspaceId: Id<"ws">) {
  return createEvent(getEvent("workspace.archived", 1), {
    workspaceId,
    correlationId: newId("cor"),
    subject: null,
    payload: { workspaceId },
  });
}

describe("workspace.archived", () => {
  it("AC-F012-2 checks isWorkspaceActive before any refresh: an archived workspace's coordinator stops without asking the provider", async () => {
    const workspace = await provisionedWorkspace();
    const mailbox = await connect(workspace.workspaceId, await providerApp(workspace.workspaceId));
    expect(await workspace.archive()).toBe("archived");
    clock.advance(MS_PER_HOUR);

    expect(await mailbox.stub.accessToken()).toEqual({ ok: false, reason: "stopped" });
    expect(refresher.requests).toHaveLength(0);
    expect(await mailbox.stub.status()).toMatchObject({ health: "stopped", nextRefreshAt: null });
    expect(await fireAlarm(mailbox)).toBe(false);
    const events = await eventsOf(workspace.workspaceId, mailbox.mailboxId);
    expect(events.map((event) => [event.type, event.payload])).toEqual([
      [
        "mailbox.health_changed",
        { mailboxId: mailbox.mailboxId, health: "stopped", previousHealth: "healthy" },
      ],
    ]);
  });

  it("AC-F012-2 CL-EVENT-04 stops the coordinators of the workspace's mailboxes, with the event's ids", async () => {
    expect(handlers.handlersFor("workspace.archived").map((each) => each.name)).toContain(
      ARCHIVED_HANDLER,
    );
    const workspace = await provisionedWorkspace();
    const app = await providerApp(workspace.workspaceId);
    const mailboxes = [
      await connect(workspace.workspaceId, app),
      await connect(workspace.workspaceId, app),
    ];
    const other = await provisionedWorkspace();
    const untouched = await connect(other.workspaceId, await providerApp(other.workspaceId));
    const remove = workspaceMailboxes.define({
      name: "test_mailboxes",
      list: (_db, workspaceId) =>
        Promise.resolve(
          [...mailboxes, untouched]
            .filter((each) => each.workspaceId === workspaceId)
            .map((each) => each.mailboxId),
        ),
    });
    try {
      const event = archived(workspace.workspaceId);
      const consumer = testRuntime(handlers);
      expect(await deliver(consumer.runtime, event)).toMatchObject({ acked: true });
      for (const mailbox of mailboxes) {
        expect(await mailbox.stub.status()).toMatchObject({
          health: "stopped",
          nextRefreshAt: null,
        });
        const [changed] = await eventsOf(workspace.workspaceId, mailbox.mailboxId);
        expect(changed).toMatchObject({
          type: "mailbox.health_changed",
          correlationId: event.correlationId,
          causationId: event.id,
        });
      }
      expect(await untouched.stub.status()).toMatchObject({ health: "healthy" });
      expect((await untouched.stub.status())?.nextRefreshAt).not.toBeNull();
    } finally {
      remove();
    }
  });

  it("CL-EVENT-03 a redelivered workspace.archived changes nothing more", async () => {
    const workspace = await provisionedWorkspace();
    const mailbox = await connect(workspace.workspaceId, await providerApp(workspace.workspaceId));
    const remove = workspaceMailboxes.define({
      name: "test_mailboxes",
      list: () => Promise.resolve([mailbox.mailboxId]),
    });
    try {
      const event = archived(workspace.workspaceId);
      const consumer = testRuntime(handlers);
      await deliver(consumer.runtime, event);
      expect(await deliver(consumer.runtime, event)).toMatchObject({ acked: true });
      expect(
        await mailbox.stub.stop({ correlationId: newId("cor"), causationId: null }),
      ).toMatchObject({ health: "stopped" });
      expect(await eventsOf(workspace.workspaceId, mailbox.mailboxId)).toHaveLength(1);
    } finally {
      remove();
    }
  });
});
