// T-051: angle.drafted is in the catalog (CL-EVENT-01, CL-EVENT-02),
// carries ids and codes only, and accepts exactly the feature's check codes
// and flag reasons.
import { CONTENT_FIELD_NAMES, findEvent, getEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
import { ANGLE_CHECKS, ANGLE_FLAG_REASONS } from "./events.ts";

describe("angle events", () => {
  it("CL-EVENT-01 CL-EVENT-02 registers angle.drafted at versions 1 and 2 on the research topic, ids only", () => {
    for (const version of [1, 2]) {
      const definition = findEvent("angle.drafted", version);
      expect(definition?.topic).toBe("research");
      for (const field of Object.keys(definition?.schema.shape ?? {}))
        expect(CONTENT_FIELD_NAMES).not.toContain(field);
    }
    expect(findEvent("angle.drafted", 3)).toBeUndefined();
  });

  it("AC-F040-2 AC-F040-3 every check code and flag reason is one the catalog accepts, and nothing else", () => {
    const schema = getEvent("angle.drafted", 2).schema;
    const base = {
      contactId: newId("ct"),
      companyId: newId("co"),
      personaId: newId("prs"),
      personaVersion: 1,
      runId: newId("cor"),
      status: "flagged",
      attempts: 2,
      reason: "check_failed",
      failedChecks: [...ANGLE_CHECKS],
      attemptChecks: [[...ANGLE_CHECKS], []],
    };
    expect(schema.safeParse(base).success).toBe(true);
    for (const reason of ANGLE_FLAG_REASONS)
      expect(schema.safeParse({ ...base, reason }).success, reason).toBe(true);
    expect(schema.safeParse({ ...base, reason: "tired" }).success).toBe(false);
    expect(schema.safeParse({ ...base, failedChecks: ["made_up"] }).success).toBe(false);
    expect(schema.safeParse({ ...base, attemptChecks: [["made_up"]] }).success).toBe(false);
    expect(schema.safeParse({ ...base, useCase: "Automate reminders" }).success).toBe(false);
  });
});
