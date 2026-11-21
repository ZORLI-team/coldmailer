// T-036: approval's events are in the catalog (CL-EVENT-01, CL-EVENT-02),
// carry ids, versions, times and reasons only, and its handlers are named.
import { CONTENT_FIELD_NAMES, findEvent, getEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
// The registry first, as the Worker loads it: approval's handlers import modules that import it.
import { handlers } from "../../events/handlers/index.ts";
import { DISCARD_REASONS } from "./events.ts";
import { APPROVAL_HANDLERS, reminderStarter, replyHolder, replySender } from "./handlers.ts";

const ids = { draftId: newId("drf"), threadId: newId("thr"), mailboxId: newId("mbx") };
const TYPES = [
  "draft.approved",
  "draft.discarded",
  "draft.released",
  "draft.approval_reminded",
  "draft.approval_escalated",
];

describe("approval events", () => {
  it("CL-EVENT-01 CL-EVENT-02 registers the approval events at version 1 on the send topic, ids only", () => {
    for (const type of TYPES) {
      const definition = findEvent(type, 1);
      expect(definition?.topic, type).toBe("send");
      expect(findEvent(type, 2)).toBeUndefined();
      for (const field of Object.keys(definition?.schema.shape ?? {}))
        expect(CONTENT_FIELD_NAMES).not.toContain(field);
    }
    expect([replyHolder().name, replySender().name, reminderStarter().name]).toEqual([
      APPROVAL_HANDLERS.held,
      APPROVAL_HANDLERS.sent,
      APPROVAL_HANDLERS.reminders,
    ]);
    expect(handlers.handlersFor("draft.released").map((handler) => handler.name)).toEqual([
      APPROVAL_HANDLERS.sent,
    ]);
  });

  it("AC-F030-2 AC-F030-4 payloads take exactly the feature's reasons and no text", () => {
    const discarded = getEvent("draft.discarded", 1).schema;
    for (const reason of DISCARD_REASONS)
      expect(discarded.safeParse({ ...ids, version: 1, reason }).success, reason).toBe(true);
    expect(discarded.safeParse({ ...ids, version: 1, reason: "bored" }).success).toBe(false);
    const approved = getEvent("draft.approved", 1).schema;
    const payload = { ...ids, version: 2, sendAt: 1, edited: true };
    expect(approved.safeParse(payload).success).toBe(true);
    expect(approved.safeParse({ ...payload, body: "Hi Priya" }).success).toBe(false);
    const reminded = getEvent("draft.approval_reminded", 1).schema;
    const waiting = { ...ids, version: 1, approverId: null, waitingSince: 0 };
    expect(reminded.safeParse(waiting).success).toBe(true);
    const released = getEvent("draft.released", 1).schema;
    expect(released.safeParse({ ...ids, version: 1, approvalId: newId("evt") }).success).toBe(true);
  });
});
