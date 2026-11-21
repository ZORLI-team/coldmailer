// T-033: triage's events are in the catalog (CL-EVENT-01, CL-EVENT-02) and
// agree with the feature's intent table; the handler leaves alone what it
// must not triage.
import { CONTENT_FIELD_NAMES, findEvent, getEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import type { HandlerContext } from "../../events/registry.ts";
import { triager, TRIAGE_HANDLERS } from "./handlers.ts";
import { INTENT_TABLE, TRIAGE_ACTIONS, TRIAGE_INTENTS } from "./intents.ts";

const ids = {
  messageId: newId("msg"),
  threadId: newId("thr"),
  mailboxId: newId("mbx"),
  contactId: null,
  companyId: null,
};

describe("triage events", () => {
  it("CL-EVENT-01 CL-EVENT-02 registers triage.completed and triage.needs_review at version 1 on the ai topic, ids only", () => {
    for (const type of ["triage.completed", "triage.needs_review"]) {
      const definition = findEvent(type, 1);
      expect(definition?.topic).toBe("ai");
      expect(findEvent(type, 2)).toBeUndefined();
      for (const field of Object.keys(definition?.schema.shape ?? {}))
        expect(CONTENT_FIELD_NAMES).not.toContain(field);
    }
  });

  it("AC-F027-4 every intent and action of the table is one the catalog accepts", () => {
    const completed = getEvent("triage.completed", 1).schema;
    for (const intent of TRIAGE_INTENTS) {
      const payload = {
        ...ids,
        intent,
        confidence: null,
        source: "rules",
        actions: [...INTENT_TABLE[intent].actions],
        reply: INTENT_TABLE[intent].reply,
        resumeOn: null,
        followUpOn: null,
      };
      expect(completed.safeParse(payload).success, intent).toBe(true);
    }
    expect(
      completed.safeParse({
        ...ids,
        intent: "interested",
        confidence: 0.9,
        source: "model",
        actions: [...TRIAGE_ACTIONS],
        reply: "full",
        resumeOn: "2026-12-04",
        followUpOn: null,
        summary: "Wants pricing.",
      }).success,
    ).toBe(false);
    const review = getEvent("triage.needs_review", 1).schema;
    expect(
      review.safeParse({ ...ids, reason: "low_confidence", intent: "question", confidence: 0.4 })
        .success,
    ).toBe(true);
    expect(
      review.safeParse({ ...ids, reason: "unsure", intent: null, confidence: null }).success,
    ).toBe(false);
  });

  it("leaves what the person wrote from their own mail app alone", async () => {
    const context = new Proxy({} as HandlerContext, {
      get() {
        throw new Error("the handler must not touch the context");
      },
    });
    const handler = triager();
    expect(handler.name).toBe(TRIAGE_HANDLERS.triaged);
    await handler.handle(
      {
        id: newId("evt"),
        type: "message.stored",
        version: 1,
        occurredAt: Date.now(),
        workspaceId: newId("ws"),
        subject: null,
        actor: null,
        correlationId: newId("cor"),
        causationId: null,
        payload: { ...ids, direction: "outbound", bounce: false },
      },
      context,
    );
  });
});
