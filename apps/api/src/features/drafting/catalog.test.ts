// T-035: drafting's events are in the catalog (CL-EVENT-01, CL-EVENT-02),
// carry ids and codes only, and accept exactly the feature's check codes and
// input reasons.
import { CONTENT_FIELD_NAMES, findEvent, getEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { DRAFT_CHECKS, DRAFT_INPUT_REASONS } from "./events.ts";
import { DRAFTING_HANDLERS, drafter, outdater } from "./handlers.ts";

const ids = { draftId: newId("drf"), threadId: newId("thr"), mailboxId: newId("mbx") };

describe("drafting events", () => {
  it("CL-EVENT-01 CL-EVENT-02 registers draft.created, draft.outdated and draft.check_failed at version 1 on the ai topic, ids only", () => {
    for (const type of ["draft.created", "draft.outdated", "draft.check_failed"]) {
      const definition = findEvent(type, 1);
      expect(definition?.topic, type).toBe("ai");
      expect(findEvent(type, 2)).toBeUndefined();
      for (const field of Object.keys(definition?.schema.shape ?? {}))
        expect(CONTENT_FIELD_NAMES).not.toContain(field);
    }
    expect([drafter().name, outdater().name]).toEqual([
      DRAFTING_HANDLERS.drafted,
      DRAFTING_HANDLERS.outdated,
    ]);
  });

  it("AC-F029-2 AC-F029-3 every check code and input reason is one the catalog accepts, and nothing else", () => {
    const failed = getEvent("draft.check_failed", 1).schema;
    const payload = { ...ids, version: 1, attempt: 1, regenerating: true };
    expect(failed.safeParse({ ...payload, checks: [...DRAFT_CHECKS] }).success).toBe(true);
    expect(failed.safeParse({ ...payload, checks: ["made_up"] }).success).toBe(false);
    expect(failed.safeParse({ ...payload, checks: [] }).success).toBe(false);
    const created = getEvent("draft.created", 1).schema;
    const base = {
      ...ids,
      messageId: newId("msg"),
      contactId: null,
      companyId: null,
      version: 2,
      status: "needs_input",
      cause: "triage",
      failedChecks: [],
    };
    for (const reason of DRAFT_INPUT_REASONS)
      expect(created.safeParse({ ...base, reason }).success, reason).toBe(true);
    expect(created.safeParse({ ...base, reason: "tired" }).success).toBe(false);
    expect(created.safeParse({ ...base, reason: null, body: "Hi Priya" }).success).toBe(false);
    const outdated = getEvent("draft.outdated", 1).schema;
    expect(outdated.safeParse({ ...ids, messageId: newId("msg"), version: 1 }).success).toBe(true);
  });
});
