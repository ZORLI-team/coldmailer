// T-038: notifications about replies reach the right people through BuildBase
// notification events (AC-F031-1), with the fake BuildBase.
import { newId } from "@ce/core/ids";
import { and, eq, resourceScopes } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  database,
  eventOf,
  handle,
  notificationsIn,
  sentEvents,
  teamWithMailboxes,
  threadIn,
  useNotifications,
} from "./fixtures/notifications.ts";
import {
  draftNotifier,
  escalationNotifier,
  interestedNotifier,
  reminderNotifier,
} from "./handlers.ts";

const harness = useNotifications();
const { api } = harness;

function triaged(threadId: string, mailboxId: string, intent: string, actions: string[]) {
  return {
    messageId: newId("msg"),
    threadId,
    mailboxId,
    contactId: null,
    companyId: null,
    intent,
    confidence: 0.93,
    source: "model",
    actions,
    reply: "full",
    resumeOn: null,
    followUpOn: null,
  };
}

describe("reply notifications", () => {
  it("AC-F031-1 an interested reply tells the mailbox's owner through BuildBase, with a link to the thread", async () => {
    const { workspaceId, seeded, member, boxes } = await teamWithMailboxes(api);
    const [box] = boxes;
    if (box === undefined) throw new Error("no mailbox");
    const threadId = await threadIn(workspaceId, box.id, "Re: Invoices");
    const actions = ["stop_company", "notify_owner"];
    const event = eventOf("triage.completed", workspaceId, "message:x", {
      ...triaged(threadId, box.id, "interested", actions),
    });

    expect(await handle(interestedNotifier(harness.deps), event)).toEqual({ kind: "processed" });

    const [sent, ...more] = notificationsIn(api, seeded.workspace._id);
    expect(more).toEqual([]);
    expect(sent).toMatchObject({
      event: "reply_interested",
      userId: member._id,
      recipients: [member._id],
      data: {
        title: "A prospect is interested",
        message: `Reply to "Re: Invoices" in ${box.address}.`,
        link: `/inbox?thread=${threadId}`,
        intent: "interested",
      },
    });
    const [recorded] = await sentEvents(workspaceId);
    expect(recorded).toMatchObject({
      correlationId: event.correlationId,
      causationId: event.id,
      subject: "message:x",
      payload: {
        notification: "reply_interested",
        channel: "buildbase",
        recipientId: member._id,
        sent: true,
        email: true,
        push: false,
        reason: null,
      },
    });
  });

  it("AC-F031-1 a meeting request is worded so; a reply triage does not flag tells nobody", async () => {
    const { workspaceId, seeded, boxes } = await teamWithMailboxes(api);
    const [box] = boxes;
    if (box === undefined) throw new Error("no mailbox");
    const threadId = await threadIn(workspaceId, box.id);
    const handler = interestedNotifier(harness.deps);
    await handle(
      handler,
      eventOf("triage.completed", workspaceId, "message:a", {
        ...triaged(threadId, box.id, "objection", ["stop_contact"]),
      }),
    );
    expect(notificationsIn(api, seeded.workspace._id)).toEqual([]);
    await handle(
      handler,
      eventOf("triage.completed", workspaceId, "message:b", {
        ...triaged(threadId, box.id, "meeting_request", ["stop_company", "notify_owner"]),
      }),
    );
    expect(notificationsIn(api, seeded.workspace._id).map((n) => n.data?.["title"])).toEqual([
      "A prospect asked to meet",
    ]);
  });

  it("CR-139 a hand-set label tells the owner only when someone else set it", async () => {
    const { workspaceId, seeded, member, boxes } = await teamWithMailboxes(api);
    const [box] = boxes;
    if (box === undefined) throw new Error("no mailbox");
    const threadId = await threadIn(workspaceId, box.id);
    const handler = interestedNotifier(harness.deps);
    const relabel = (actor: string) => ({
      ...eventOf("triage.completed", workspaceId, "message:r", {
        ...triaged(threadId, box.id, "interested", ["stop_company", "notify_owner"]),
        source: "person",
      }),
      actor,
    });
    await handle(handler, relabel(member._id));
    expect(notificationsIn(api, seeded.workspace._id)).toEqual([]);
    await handle(handler, relabel("usr_colleague"));
    expect(notificationsIn(api, seeded.workspace._id).map((n) => n.userId)).toEqual([member._id]);
  });

  it("CR-139 a mailbox whose owner left tells the admins instead, without its subject", async () => {
    const { workspaceId, seeded, member, admin, boxes } = await teamWithMailboxes(api);
    const [box] = boxes;
    if (box === undefined) throw new Error("no mailbox");
    const threadId = await threadIn(workspaceId, box.id, "Re: Private pricing");
    const rows = database();
    await rows.batch([
      rows
        .forWorkspace(workspaceId)
        .update(
          resourceScopes,
          { state: "awaiting_transfer" },
          and(eq(resourceScopes.resourceType, "mailbox"), eq(resourceScopes.resourceId, box.id)),
        ),
    ]);
    await handle(
      interestedNotifier(harness.deps),
      eventOf("triage.completed", workspaceId, "message:d", {
        ...triaged(threadId, box.id, "interested", ["stop_company", "notify_owner"]),
      }),
    );
    const sent = notificationsIn(api, seeded.workspace._id);
    expect(sent.map((n) => n.userId)).not.toContain(member._id);
    expect(sent.map((n) => n.userId)).toContain(admin._id);
    expect(JSON.stringify(sent)).not.toContain("Private pricing");
  });

  it("AC-F031-1 a draft awaiting approval or needing input tells the owner; a person's own rewrite does not", async () => {
    const { workspaceId, seeded, member, boxes } = await teamWithMailboxes(api);
    const [box] = boxes;
    if (box === undefined) throw new Error("no mailbox");
    const threadId = await threadIn(workspaceId, box.id, "Pricing");
    const handler = draftNotifier(harness.deps);
    const draft = (status: string, reason: string | null, cause: string) =>
      eventOf("draft.created", workspaceId, "draft:x", {
        draftId: newId("drf"),
        threadId,
        mailboxId: box.id,
        messageId: newId("msg"),
        contactId: null,
        companyId: null,
        version: 1,
        status,
        reason,
        cause,
        failedChecks: reason === "check_failed" ? ["too_long"] : [],
      });
    await handle(handler, draft("needs_approval", null, "triage"));
    await handle(handler, draft("needs_input", "check_failed", "redraft"));
    await handle(handler, draft("needs_approval", null, "rewrite"));

    const sent = notificationsIn(api, seeded.workspace._id);
    expect(sent.map((n) => [n.event, n.userId, n.data?.["message"]])).toEqual([
      ["draft_needs_approval", member._id, 'Reply to "Pricing".'],
      [
        "draft_needs_input",
        member._id,
        'The reply to "Pricing" needs you: it did not pass its checks.',
      ],
    ]);
  });

  it("AC-F031-1 an approval reminder goes to the approver; the escalation to the admins, without the subject", async () => {
    const { workspaceId, seeded, member, admin, boxes } = await teamWithMailboxes(api);
    const [box] = boxes;
    if (box === undefined) throw new Error("no mailbox");
    const threadId = await threadIn(workspaceId, box.id, "Private matter");
    const waiting = {
      draftId: newId("drf"),
      threadId,
      mailboxId: box.id,
      version: 1,
      approverId: member._id,
      waitingSince: 0,
    };
    await handle(
      reminderNotifier(harness.deps),
      eventOf("draft.approval_reminded", workspaceId, "draft:x", waiting),
    );
    await handle(
      escalationNotifier(harness.deps),
      eventOf("draft.approval_escalated", workspaceId, "draft:x", waiting),
    );

    const [reminder, ...escalations] = notificationsIn(api, seeded.workspace._id);
    expect(reminder).toMatchObject({ event: "draft_approval_reminder", userId: member._id });
    expect(escalations.map((n) => n.userId).sort()).toEqual([seeded.owner._id, admin._id].sort());
    for (const escalation of escalations) {
      expect(escalation.event).toBe("draft_approval_escalated");
      expect(JSON.stringify(escalation.data)).not.toContain("Private matter");
      expect(escalation.data?.["message"]).toContain(box.address);
    }
  });
});
