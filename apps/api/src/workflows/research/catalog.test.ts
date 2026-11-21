// T-048: the research events are in the catalog (CL-EVENT-01, CL-EVENT-02),
// on the research topic, carry ids, counts and reasons only, and the
// handlers are registered for the events they react to.
import { CONTENT_FIELD_NAMES, findEvent, getEvent } from "@ce/core/events";
import { newId } from "@ce/core/ids";
import { describe, expect, it } from "vitest";
// The registry first, as the Worker loads it.
import { handlers } from "../../events/handlers/index.ts";
import { RESEARCH_FAILURE_REASONS, RESEARCH_THIN_REASONS } from "./events.ts";
import { RESEARCH_HANDLERS } from "./handlers.ts";

const run = {
  companyId: newId("co"),
  personaId: newId("prs"),
  personaVersion: 2,
  runId: newId("cor"),
};
const TYPES = ["research.started", "research.completed", "research.failed"];

describe("research events", () => {
  it("CL-EVENT-01 CL-EVENT-02 registers the research events at version 1 on the research topic, ids only", () => {
    for (const type of TYPES) {
      const definition = findEvent(type, 1);
      expect(definition?.topic, type).toBe("research");
      expect(findEvent(type, 2)).toBeUndefined();
      for (const field of Object.keys(definition?.schema.shape ?? {}))
        expect(CONTENT_FIELD_NAMES).not.toContain(field);
    }
    expect(getEvent("research.started", 1).schema.safeParse(run).success).toBe(true);
    expect(
      getEvent("research.started", 1).schema.safeParse({ ...run, brief: "Agency" }).success,
    ).toBe(false);
  });

  it("AC-F037-4 research.completed says whether it is thin and why, with the reasons research uses", () => {
    const completed = getEvent("research.completed", 1).schema;
    const counts = { pagesRead: 3, evidence: 2 };
    expect(completed.safeParse({ ...run, ...counts, thin: false, thinReason: null }).success).toBe(
      true,
    );
    for (const thinReason of RESEARCH_THIN_REASONS)
      expect(completed.safeParse({ ...run, ...counts, thin: true, thinReason }).success).toBe(true);
    expect(completed.safeParse({ ...run, ...counts, thin: true, thinReason: "slow" }).success).toBe(
      false,
    );
    const failed = getEvent("research.failed", 1).schema;
    for (const reason of RESEARCH_FAILURE_REASONS)
      expect(failed.safeParse({ ...run, reason }).success).toBe(true);
  });

  it("CL-EVENT-03 registers each handler under a stable name for the events it reacts to", () => {
    const registered = handlers
      .list()
      .filter((entry) => (Object.values(RESEARCH_HANDLERS) as string[]).includes(entry.handler));
    expect(registered).toEqual([
      { type: "workspace.archived", handler: RESEARCH_HANDLERS.workspaceArchived },
      { type: "research.completed", handler: RESEARCH_HANDLERS.finished },
    ]);
  });
});
