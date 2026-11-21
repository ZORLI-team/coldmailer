// T-031: the inbound sync's events are registered with strict, id-only
// payloads (CL-EVENT-01, CL-EVENT-02), and its message.sent handler is
// idempotent and keeps the event's ids (CL-EVENT-03, CL-EVENT-04).
import { findEvent, getEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { deliver } from "../../events/fixtures/messages.ts";
import { handlers } from "../../events/handlers/index.ts";
import {
  connectedSmtp,
  consumer,
  eventsOfType,
  provisionedWorkspace,
  queues,
  sendCold,
  threadRows,
  useInbound,
} from "./fixtures/inbound.ts";
import { INBOUND_HANDLERS } from "./handlers.ts";

useInbound();

const TYPES = [
  "mail.notification_received",
  "message.received",
  "message.stored",
  "message.skipped",
  "thread.matched",
  "bounce.detected",
];

describe("inbound events", () => {
  it("CL-EVENT-01 CL-EVENT-02 registers F-025's events at version 1 on the mail topic, refusing content and unknown fields", () => {
    for (const type of TYPES) {
      expect(findEvent(type, 1)).toBeDefined();
      expect(getEvent(type, 1).topic).toBe("mail");
    }
    const stored = getEvent("message.stored", 1).schema;
    const payload = {
      messageId: newId("msg"),
      mailboxId: newId("mbx"),
      threadId: newId("thr"),
      direction: "inbound",
      bounce: false,
    };
    expect(stored.safeParse(payload).success).toBe(true);
    expect(stored.safeParse({ ...payload, subject: "Re: hello" }).success).toBe(false);
    const bounce = getEvent("bounce.detected", 1).schema;
    expect(
      bounce.safeParse({
        messageId: newId("msg"),
        bouncedMessageId: newId("msg"),
        mailboxId: newId("mbx"),
        kind: "hard",
        status: "5.1.1",
        recipientHash: "priya@northwind.example",
      }).success,
    ).toBe(false);
  });

  it("CL-EVENT-01 the handlers are registered for the events they read", () => {
    expect(handlers.list()).toEqual(
      expect.arrayContaining([
        { type: "mail.notification_received", handler: INBOUND_HANDLERS.pushRead },
        { type: "mailbox.connected", handler: INBOUND_HANDLERS.syncStarted },
        { type: "message.sent", handler: INBOUND_HANDLERS.sentThreaded },
        { type: "bounce.detected", handler: INBOUND_HANDLERS.bounceRecorded },
      ]),
    );
  });

  it("CL-EVENT-03 CL-EVENT-04 message.sent delivered twice opens one thread, with the event's correlation and causation ids", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const mailbox = await connectedSmtp(workspaceId);
    const cold = await sendCold(mailbox);
    const sent = queues
      .all()
      .find((event) => event.type === "message.sent" && event.payload.messageId === cold.messageId);
    const runtime = consumer();
    expect(await deliver(runtime, sent)).toMatchObject({ acked: true });
    expect(await deliver(runtime, sent)).toMatchObject({ acked: true });
    expect(await threadRows(workspaceId)).toHaveLength(1);
    const matched = await eventsOfType(workspaceId, ["thread.matched"]);
    expect(matched).toHaveLength(1);
    expect(matched[0]).toMatchObject({
      correlationId: sent?.correlationId,
      causationId: sent?.id,
      payload: { messageId: cold.messageId, rule: "new_thread", contactId: null, companyId: null },
    });
  });
});
