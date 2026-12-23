// T-038: notifications that keep mail flowing (AC-F031-1): a mailbox
// disconnected or paused, a sending domain failing, a provider app refused,
// and the instance's alerts, through the fake BuildBase.
import { BRAND } from "@ce/brand";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import {
  domainIn,
  eventOf,
  handle,
  mailboxOf,
  notificationsIn,
  providerAppIn,
  sentEvents,
  teamWithMailboxes,
  useNotifications,
} from "./fixtures/notifications.ts";
import {
  alertNotifier,
  disconnectNotifier,
  domainNotifier,
  pauseNotifier,
  providerAppNotifier,
} from "./handlers.ts";

const harness = useNotifications();
const { api } = harness;

describe("mailbox and system notifications", () => {
  it("AC-F031-1 a disconnected mailbox tells its owner to reconnect; a bounce pause tells them too, once", async () => {
    const { workspaceId, seeded, member, boxes } = await teamWithMailboxes(api);
    const [box] = boxes;
    if (box === undefined) throw new Error("no mailbox");
    const subject = `mailbox:${box.id}`;
    const providerAppId = newId("app");
    await handle(
      disconnectNotifier(harness.deps),
      eventOf("credential.revoked", workspaceId, subject, {
        mailboxId: box.id,
        providerAppId,
        reason: "invalid_grant",
      }),
    );
    const pauses = pauseNotifier(harness.deps);
    // The Reconnect needed pause comes with credential.revoked, which already told the owner.
    await handle(
      pauses,
      eventOf("mailbox.paused", workspaceId, subject, {
        mailboxId: box.id,
        reason: "reconnect_needed",
      }),
    );
    await handle(
      pauses,
      eventOf("mailbox.paused", workspaceId, subject, { mailboxId: box.id, reason: "bounce_rate" }),
    );

    const sent = notificationsIn(api, seeded.workspace._id);
    expect(sent.map((n) => [n.event, n.userId, n.data?.["link"]])).toEqual([
      ["mailbox_disconnected", member._id, "/mailboxes/connect"],
      ["mailbox_paused", member._id, "/mailboxes/connect"],
    ]);
    expect(sent[0]?.data?.["message"]).toContain(box.address);
    expect((await sentEvents(workspaceId)).map((row) => row.subject)).toEqual([subject, subject]);
  });

  it("CR-169 a mailbox paused for refusals or spam reports tells its owner which", async () => {
    const { workspaceId, seeded, boxes } = await teamWithMailboxes(api, ["personal"]);
    const [box] = boxes;
    if (box === undefined) throw new Error("no mailbox");
    for (const reason of ["refusal_rate", "complaint_rate", "manual"])
      await handle(
        pauseNotifier(harness.deps),
        eventOf("mailbox.paused", workspaceId, `mailbox:${box.id}`, { mailboxId: box.id, reason }),
      );
    const messages = notificationsIn(api, seeded.workspace._id).map((n) => n.data?.["message"]);
    expect(messages).toEqual([
      expect.stringContaining("refused by spam filters"),
      expect.stringContaining("reported as spam"),
    ]);
  });

  it("AC-F031-1 a failing sending domain tells the owners of its mailboxes, each once", async () => {
    const { workspaceId, seeded, member, colleague, boxes } = await teamWithMailboxes(api, [
      "personal",
      "shared",
    ]);
    const other = await mailboxOf(workspaceId, colleague, "personal");
    const domainId = await domainIn(workspaceId, "trybrightside.example", member._id);
    await handle(
      domainNotifier(harness.deps),
      eventOf("domain.failed", workspaceId, `domain:${domainId}`, {
        domainId,
        failed: ["spf", "dmarc"],
        mailboxIds: [...boxes.map((box) => box.id), other.id],
      }),
    );
    const sent = notificationsIn(api, seeded.workspace._id);
    expect(sent.map((n) => n.userId)).toEqual([member._id, colleague._id]);
    expect(sent[0]).toMatchObject({
      event: "domain_failed",
      data: {
        message:
          "trybrightside.example fails its SPF, DMARC check. Its mailboxes do not send until it passes again.",
        link: "/mailboxes/domains",
      },
    });
  });

  it("AC-F031-1 a refused provider app tells the workspace's admins; an instance app the instance admins", async () => {
    const { workspaceId, seeded, admin } = await teamWithMailboxes(api);
    await api.signIn(seeded.owner);
    const handler = providerAppNotifier(harness.deps);
    const own = await providerAppIn(workspaceId, "Brightside Google", admin._id);
    await handle(
      handler,
      eventOf("provider_app.broken", workspaceId, `provider_app:${own}`, {
        providerAppId: own,
        provider: "google",
        reason: "invalid_client",
      }),
    );
    expect(
      notificationsIn(api, seeded.workspace._id)
        .map((n) => n.userId)
        .sort(),
    ).toEqual([seeded.owner._id, admin._id].sort());

    const shared = await providerAppIn(null, `Instance Google ${crypto.randomUUID()}`, admin._id);
    await handle(
      handler,
      eventOf("provider_app.broken", null, `provider_app:${shared}`, {
        providerAppId: shared,
        provider: "google",
        reason: "invalid_client",
      }),
    );
    const sent = notificationsIn(api, seeded.workspace._id);
    expect(sent).toHaveLength(3);
    expect(sent[2]).toMatchObject({
      event: "provider_app_broken",
      userId: seeded.owner._id,
      data: { link: "/settings/provider-apps" },
    });
    expect(String(sent[2]?.data?.["message"])).toContain("Google refused the app");
  });

  it("AC-F031-1 an instance alert tells each instance admin, in a workspace they belong to", async () => {
    const { seeded } = await teamWithMailboxes(api);
    await api.signIn(seeded.owner);
    const event = eventOf("alert.raised", null, "alert:queue_lag", {
      alert: "queue_lag",
      topic: "mail",
      count: 40,
      minutes: 12,
    });
    await handle(alertNotifier(harness.deps), event);
    const [sent] = notificationsIn(api, seeded.workspace._id);
    expect(sent).toMatchObject({
      event: "system_alert",
      userId: seeded.owner._id,
      data: {
        title: `${BRAND.name} needs a look`,
        message: "The mail queue is 12 minutes behind, with 40 events waiting.",
        alert: "queue_lag",
      },
    });
    const recorded = (await sentEvents(null)).filter((row) => row.causationId === event.id);
    expect(recorded.map((row) => row.payload)).toEqual([
      expect.objectContaining({ notification: "system_alert", recipientId: seeded.owner._id }),
    ]);
  });
});
