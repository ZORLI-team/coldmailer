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
      expect(findEvent(type, 2)).toBeUndefined();
      for (const field of Object.keys(definition?.schema.shape ?? {}))
        expect(CONTENT_FIELD_NAMES).not.toContain(field);
    }
  });

  it("AC-F032-3 a stop records one of the engine's reasons, and no address or text", () => {
    const stopped = getEvent("enrollment.stopped", 1).schema;
    for (const reason of STOP_REASONS)
      expect(stopped.safeParse({ ...ids, reason, stepsSent: 1, messageId: null }).success).toBe(
        true,
      );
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
    expect(registered).toHaveLength(6);
    expect(registered).toEqual(
      expect.arrayContaining([
        { type: "message.received", handler: SEQUENCE_HANDLERS.replyHeld },
        { type: "triage.completed", handler: SEQUENCE_HANDLERS.triageApplied },
        { type: "bounce.detected", handler: SEQUENCE_HANDLERS.bounceStopped },
        { type: "contact.suppressed", handler: SEQUENCE_HANDLERS.suppressionStopped },
        { type: "credential.removed", handler: SEQUENCE_HANDLERS.mailboxRemoved },
        { type: "workspace.archived", handler: SEQUENCE_HANDLERS.workspaceArchived },
      ]),
    );
  });
});
