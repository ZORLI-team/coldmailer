// T-052: the review queue's events are registered with a version and a
// strict payload of ids and choices (CL-EVENT-01, CL-EVENT-02), and the
// feature's lists match the catalog's.
import { CONTENT_FIELD_NAMES, findEvent, getEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { CALIBRATION_MARKS, REJECT_REASONS } from "./events.ts";

const angle = {
  contactId: newId("ct"),
  companyId: newId("co"),
  personaId: newId("prs"),
  personaVersion: 1,
  runId: newId("cor"),
};

describe("the review events", () => {
  it("CL-EVENT-01 CL-EVENT-02 angle.approved, angle.rejected and calibration.marked are registered at version 1 with id-only payloads", () => {
    for (const type of ["angle.approved", "angle.rejected", "calibration.marked"]) {
      const definition = findEvent(type, 1);
      expect(definition?.topic).toBe("research");
      for (const field of Object.keys(definition?.schema.shape ?? {}))
        expect(CONTENT_FIELD_NAMES).not.toContain(field);
    }
    const approved = getEvent("angle.approved", 1).schema;
    expect(
      approved.safeParse({
        ...angle,
        edited: true,
        sequenceId: newId("seq"),
        enrollmentId: newId("enr"),
      }).success,
    ).toBe(true);
    expect(
      approved.safeParse({
        ...angle,
        edited: true,
        sequenceId: newId("seq"),
        enrollmentId: newId("enr"),
        body: "Hi Daniel",
      }).success,
    ).toBe(false);
    const rejected = getEvent("angle.rejected", 1).schema;
    for (const reason of REJECT_REASONS)
      expect(rejected.safeParse({ ...angle, reason }).success).toBe(true);
    expect(rejected.safeParse({ ...angle, reason: "too expensive" }).success).toBe(false);
    const marked = getEvent("calibration.marked", 1).schema;
    for (const mark of CALIBRATION_MARKS)
      expect(
        marked.safeParse({
          companyId: angle.companyId,
          personaId: angle.personaId,
          personaVersion: 1,
          mark,
        }).success,
      ).toBe(true);
  });

  it("AC-F041-3 angle.approved says whether the person edited the angle, for results", () => {
    const approved = getEvent("angle.approved", 1).schema;
    expect(
      approved.safeParse({ ...angle, sequenceId: newId("seq"), enrollmentId: newId("enr") })
        .success,
    ).toBe(false);
  });
});
