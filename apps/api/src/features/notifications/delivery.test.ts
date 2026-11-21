// T-038: how notifications are delivered: BuildBase decides the channels by
// each person's preferences (AC-F031-2), a redelivered or retried event tells
// nobody twice (CL-EVENT-03), an archived workspace is told nothing, and a
// later feature plugs in its own notification (research, AC-F031-1).
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  eventOf,
  handle,
  notificationsIn,
  sentEvents,
  teamWithMailboxes,
  threadIn,
  unownedMailbox,
  useNotifications,
} from "./fixtures/notifications.ts";
import { escalationNotifier, notificationHandler, reminderNotifier } from "./handlers.ts";

const harness = useNotifications();
const { api } = harness;

async function waitingDraft(approverId: string | null) {
  const setup = await teamWithMailboxes(api);
  const [box] = setup.boxes;
  if (box === undefined) throw new Error("no mailbox");
  const threadId = await threadIn(setup.workspaceId, box.id);
  const payload = {
    draftId: newId("drf"),
    threadId,
    mailboxId: box.id,
    version: 2,
    approverId,
    waitingSince: 0,
  };
  return { ...setup, box, payload };
}

describe("delivering notifications", () => {
  it("AC-F031-2 sends BuildBase's notification event for the person, and records the channels BuildBase chose", async () => {
    const { workspaceId, seeded, payload } = await waitingDraft(null);
    // Someone who left the workspace: BuildBase resolves nobody and says why.
    const gone = api.fake.addUser({ email: `gone-${crypto.randomUUID()}@example.com` });
    const event = eventOf("draft.approval_reminded", workspaceId, "draft:x", {
      ...payload,
      approverId: gone._id,
    });
    await handle(reminderNotifier(harness.deps), event);
    expect(notificationsIn(api, seeded.workspace._id)).toEqual([
      expect.objectContaining({
        event: "draft_approval_reminder",
        userId: gone._id,
        recipients: [],
      }),
    ]);
    const [recorded] = await sentEvents(workspaceId);
    expect(recorded?.payload).toEqual({
      notification: "draft_approval_reminder",
      channel: "buildbase",
      recipientId: gone._id,
      sent: false,
      email: false,
      push: false,
      reason: "no_recipients",
    });
  });

  it("AC-F031-1 a mailbox nobody owns has its notifications go to the workspace's admins", async () => {
    const { workspaceId, seeded, admin, payload } = await waitingDraft(null);
    const mailboxId = await unownedMailbox(workspaceId);
    const threadId = await threadIn(workspaceId, mailboxId);
    await handle(
      reminderNotifier(harness.deps),
      eventOf("draft.approval_reminded", workspaceId, "draft:x", {
        ...payload,
        mailboxId,
        threadId,
      }),
    );
    expect(
      notificationsIn(api, seeded.workspace._id)
        .map((n) => n.userId)
        .sort(),
    ).toEqual([seeded.owner._id, admin._id].sort());
  });

  it("CL-EVENT-03 a redelivered event tells nobody twice; a retry after a failure part way sends only the rest", async () => {
    const { workspaceId, seeded, payload } = await waitingDraft(null);
    const handler = escalationNotifier(harness.deps);
    const event = eventOf("draft.approval_escalated", workspaceId, "draft:x", payload);

    harness.failNthSend(2);
    try {
      expect(await handle(handler, event)).toMatchObject({ kind: "retry" });
      expect(notificationsIn(api, seeded.workspace._id)).toHaveLength(1);
      expect(await sentEvents(workspaceId)).toEqual([]);
      expect(await handle(handler, event, 2)).toEqual({ kind: "processed" });
    } finally {
      harness.failNthSend(null);
    }
    expect(await handle(handler, event, 3)).toEqual({ kind: "skipped" });

    const sent = notificationsIn(api, seeded.workspace._id);
    expect(sent).toHaveLength(2);
    expect(new Set(sent.map((n) => n.userId)).size).toBe(2);
    const recorded = await sentEvents(workspaceId);
    expect(recorded.map((row) => String(row.payload["recipientId"])).sort()).toEqual(
      sent.map((n) => n.userId).sort(),
    );
  });

  it("tells nobody about a workspace that was archived", async () => {
    const { workspaceId, seeded, payload } = await waitingDraft(null);
    await api.send("workspace.deleted", { workspace: seeded.workspace });
    const event = eventOf("draft.approval_escalated", workspaceId, "draft:x", payload);
    expect(await handle(escalationNotifier(harness.deps), event)).toEqual({ kind: "processed" });
    expect(notificationsIn(api, seeded.workspace._id)).toEqual([]);
    expect(await sentEvents(workspaceId)).toEqual([]);
  });

  it("AC-F031-1 a later feature sends its own notification, such as research finished, the same way", async () => {
    const { workspaceId, seeded, member } = await waitingDraft(null);
    const researched = notificationHandler(
      "test.research_finished",
      () => ({
        kind: "research_finished",
        audience: { kind: "people", userIds: [member._id] },
        data: { title: "Research finished", message: "Acme Ltd is ready.", link: "/companies" },
        slack: null,
      }),
      harness.deps,
    );
    await handle(
      researched,
      eventOf("draft.approval_escalated", workspaceId, "company:x", {
        draftId: newId("drf"),
        threadId: newId("thr"),
        mailboxId: newId("mbx"),
        version: 1,
        approverId: null,
        waitingSince: 0,
      }),
    );
    expect(notificationsIn(api, seeded.workspace._id)).toEqual([
      expect.objectContaining({ event: "research_finished", userId: member._id }),
    ]);
  });
});
