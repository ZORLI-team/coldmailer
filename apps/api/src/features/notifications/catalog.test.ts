// T-038: `notification.sent` is registered (CL-EVENT-01, CL-EVENT-02) and
// the feature's list of notifications is the catalog's.
import { getEvent } from "@ce/core/events";
import { describe, expect, it } from "vitest";
import { NOTIFICATION_KINDS, SLACK_KINDS } from "./kinds.ts";

describe("the notification event", () => {
  it("CL-EVENT-01 registers notification.sent v1 with the feature's notifications", () => {
    const definition = getEvent("notification.sent", 1);
    expect(definition.topic).toBe("system");
    const valid = {
      notification: "reply_interested",
      channel: "buildbase",
      recipientId: "0123456789abcdef01234567",
      sent: true,
      email: true,
      push: true,
      reason: null,
    };
    expect(definition.schema.safeParse(valid).success).toBe(true);
    for (const kind of NOTIFICATION_KINDS)
      expect(definition.schema.safeParse({ ...valid, notification: kind }).success).toBe(true);
    expect(definition.schema.safeParse({ ...valid, notification: "other" }).success).toBe(false);
    expect(SLACK_KINDS.every((kind) => NOTIFICATION_KINDS.includes(kind))).toBe(true);
  });

  it("CL-EVENT-02 carries ids and short codes, never the message", () => {
    const definition = getEvent("notification.sent", 1);
    const base = {
      notification: "reply_interested",
      channel: "slack",
      recipientId: null,
      sent: false,
      email: false,
      push: false,
      reason: "channel_is_archived",
    };
    expect(definition.schema.safeParse(base).success).toBe(true);
    expect(definition.schema.safeParse({ ...base, message: "Reply to Invoices" }).success).toBe(
      false,
    );
    expect(definition.schema.safeParse({ ...base, reason: "Slack said: no" }).success).toBe(false);
  });
});
