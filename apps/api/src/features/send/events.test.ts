// T-030: the send interface's events are registered with strict, id-only
// payloads (CL-EVENT-01, CL-EVENT-02).
import { CONTENT_FIELD_NAMES, getEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { SEND_BLOCK_REASONS } from "./model.ts";

const TYPES = ["send.requested", "send.blocked", "message.sent", "send.failed"] as const;

describe("send events", () => {
  it("CL-EVENT-01 CL-EVENT-02 registers send.requested, send.blocked, message.sent and send.failed with strict id-only payloads", () => {
    for (const type of TYPES) {
      const entry = getEvent(type, 1);
      expect(entry.topic).toBe("send");
      for (const field of Object.keys(entry.schema.shape))
        expect(CONTENT_FIELD_NAMES).not.toContain(field);
      for (const field of ["subject", "address", "to", "from"])
        expect(Object.keys(entry.schema.shape)).not.toContain(field);
    }
    const sent = {
      messageId: newId("msg"),
      mailboxId: newId("mbx"),
      purpose: "cold",
      threadId: null,
    };
    expect(getEvent("message.sent", 1).schema.safeParse(sent).success).toBe(true);
    expect(getEvent("message.sent", 1).schema.safeParse({ ...sent, body: "Hi" }).success).toBe(
      false,
    );
  });

  it("CL-EVENT-01 every block reason the send interface answers is one send.blocked accepts", () => {
    const schema = getEvent("send.blocked", 1).schema;
    for (const reason of SEND_BLOCK_REASONS)
      expect(
        schema.safeParse({
          mailboxId: newId("mbx"),
          purpose: "cold",
          idempotencyKey: "k",
          reason,
          code: "x.y",
        }).success,
      ).toBe(true);
    expect(
      schema.safeParse({
        mailboxId: newId("mbx"),
        purpose: "cold",
        idempotencyKey: "k",
        reason: "other",
        code: "x.y",
      }).success,
    ).toBe(false);
  });
});
