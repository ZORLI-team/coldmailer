// T-039: the enrolment events are in the catalog (CL-EVENT-01, CL-EVENT-02),
// carry ids, reasons, counts and times only, and the handlers are named and
// registered for the events they react to.
import { CONTENT_FIELD_NAMES, findEvent, getEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
// The registry first, as the Worker loads it.
import { handlers } from "../../events/handlers/index.ts";
import { PAUSE_REASONS, STOP_REASONS } from "./events.ts";
import { SEQUENCE_HANDLERS } from "./handlers.ts";

const ids = { enrollmentId: newId("enr"), sequenceId: newId("seq"), mailboxId: newId("mbx") };
const TYPES = [
  "enrollment.started",
  "enrollment.stopped",
  "enrollment.completed",
  "enrollment.paused",
  "enrollment.resumed",
];

describe("enrolment events", () => {
  it("CL-EVENT-01 CL-EVENT-02 registers the enrolment events at version 1 on the send topic, ids only", () => {
    for (const type of TYPES) {
      const definition = findEvent(type, 1);
      expect(definition?.topic, type).toBe("send");
      // Only `enrollment.stopped` has a version 2 (the reasons campaigns add, T-053) 3 (CR-158), 4 (CR-169) and 5 (CR-260).
      expect(findEvent(type, 2) === undefined, type).toBe(type !== "enrollment.stopped");
      for (const field of Object.keys(definition?.schema.shape ?? {}))
        expect(CONTENT_FIELD_NAMES).not.toContain(field);
    }
    expect(findEvent("enrollment.stopped", 2)?.topic).toBe("send");
  });

  it("AC-F032-3 a stop records one of the engine's reasons, and no address or text", () => {
    const stopped = getEvent("enrollment.stopped", 1).schema;
    const stoppedV2 = getEvent("enrollment.stopped", 2).schema;
    const stoppedV3 = getEvent("enrollment.stopped", 3).schema;
    const stoppedV4 = getEvent("enrollment.stopped", 4).schema;
    const stoppedV5 = getEvent("enrollment.stopped", 5).schema;
    const v5Only = ["campaign_ended"];
    const v4Only = ["not_delivered", ...v5Only];
    const v3Only = ["meeting_booked", ...v4Only];
    const v2Only = ["address_not_enrollable", "do_not_contact"];
    for (const reason of STOP_REASONS) {
      const payload = { ...ids, reason, stepsSent: 1, messageId: null };
      expect(stopped.safeParse(payload).success, reason).toBe(
        ![...v2Only, ...v3Only].includes(reason),
      );
      expect(stoppedV2.safeParse(payload).success, reason).toBe(!v3Only.includes(reason));
      expect(stoppedV3.safeParse(payload).success, reason).toBe(!v4Only.includes(reason));
      expect(stoppedV4.safeParse(payload).success, reason).toBe(!v5Only.includes(reason));
      expect(stoppedV5.safeParse(payload).success, reason).toBe(true);
    }
    expect(
      stopped.safeParse({ ...ids, reason: "bored", stepsSent: 1, messageId: null }).success,
    ).toBe(false);
    expect(
      stopped.safeParse({
        ...ids,
        reason: "replied",
        stepsSent: 1,
        messageId: null,
        email: "a@b.c",
      }).success,
    ).toBe(false);
    const paused = getEvent("enrollment.paused", 1).schema;
    for (const reason of PAUSE_REASONS)
      expect(paused.safeParse({ ...ids, reason, resumeAt: null }).success).toBe(true);
  });

  it("CL-EVENT-03 registers each handler under a stable name for the events it reacts to", () => {
    const registered = handlers.list().filter((entry) => entry.handler.startsWith("sequences."));
    expect(registered).toHaveLength(14);
    expect(registered).toEqual(
      expect.arrayContaining([
        { type: "message.received", handler: SEQUENCE_HANDLERS.replyHeld },
        { type: "triage.completed", handler: SEQUENCE_HANDLERS.triageApplied },
        { type: "bounce.detected", handler: SEQUENCE_HANDLERS.bounceStopped },
        { type: "contact.suppressed", handler: SEQUENCE_HANDLERS.suppressionStopped },
        { type: "credential.removed", handler: SEQUENCE_HANDLERS.mailboxRemoved },
        { type: "workspace.archived", handler: SEQUENCE_HANDLERS.workspaceArchived },
        { type: "credential.connected", handler: SEQUENCE_HANDLERS.sendingUnblocked },
        { type: "mailbox.resumed", handler: SEQUENCE_HANDLERS.sendingUnblocked },
        { type: "mailbox.health_changed", handler: SEQUENCE_HANDLERS.sendingUnblocked },
        { type: "domain.checked", handler: SEQUENCE_HANDLERS.sendingUnblocked },
        { type: "meeting.booked", handler: SEQUENCE_HANDLERS.meetingStopped },
        { type: "setting.changed", handler: SEQUENCE_HANDLERS.sendingUnblocked },
        { type: "message.sent", handler: SEQUENCE_HANDLERS.stepSettled },
        { type: "send.failed", handler: SEQUENCE_HANDLERS.stepSettled },
      ]),
    );
  });
});
