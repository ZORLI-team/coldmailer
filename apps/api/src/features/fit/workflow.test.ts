// T-049, CR-185: fit scoring as a step of the ResearchWorkflow, run locally
// by the Workers runtime: the persona's hard rules first, then the checked
// answers of the agent that did the research against the persona's
// threshold, saved with company.scored. No real host is reached.
import { FIT_THRESHOLD_DEFAULT } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { settle } from "../tasks/fixtures/research.ts";
import {
  fitRecordOf,
  researched,
  researchSetUp,
  TURNED_AWAY,
  useResearch,
  web,
} from "./fixtures/fit.ts";

useResearch();

describe("fit scoring in the research run", () => {
  it("AC-F038-2 the answers score the researched company with a reason, against the persona's threshold", async () => {
    const setUp = await researchSetUp({ employees: 60, location: "Leeds, UK" });
    const { params, status } = await researched(setUp);
    expect(status).toBe("completed");
    const { row, events } = await fitRecordOf(setUp.workspaceId, setUp.companyId);
    expect(row).toMatchObject({
      status: "accepted",
      source: "answers",
      threshold: FIT_THRESHOLD_DEFAULT,
      rule: null,
      runId: params.runId,
      personaVersion: setUp.persona.version,
      model: null,
      provider: null,
      promptVersion: null,
    });
    expect(row?.score).toBeGreaterThanOrEqual(FIT_THRESHOLD_DEFAULT);
    expect(row?.reason).not.toBe("");
    expect(events).toEqual([
      {
        payload: {
          companyId: setUp.companyId,
          personaId: setUp.persona.id,
          personaVersion: setUp.persona.version,
          runId: params.runId,
          status: "accepted",
          source: "answers",
          score: row?.score,
          threshold: FIT_THRESHOLD_DEFAULT,
          rule: null,
        },
        actor: setUp.persona.actor,
        correlationId: params.correlationId,
      },
    ]);
  });

  it("AC-F038-2 a must-have the pages deny rejects the company, keeping the reason", async () => {
    const setUp = await researchSetUp();
    await researched(setUp, TURNED_AWAY(setUp));
    const { row, events } = await fitRecordOf(setUp.workspaceId, setUp.companyId);
    expect(row).toMatchObject({ status: "rejected", source: "answers", rule: "must_have" });
    expect(row?.reason).toContain("Retainers start at three months");
    expect(events.map((event) => event.payload["status"])).toEqual(["rejected"]);
  });

  it("AC-F038-1 a hard rule rejects the company whatever the answers say", async () => {
    const setUp = await researchSetUp({ employees: 8 });
    await researched(setUp, { team_size: null });
    const { row, events } = await fitRecordOf(setUp.workspaceId, setUp.companyId);
    expect(row).toMatchObject({
      status: "rejected",
      source: "rules",
      rule: "size",
      score: null,
      reason: "8 people, fewer than the 20 wanted.",
    });
    expect(events[0]?.payload).toMatchObject({ status: "rejected", source: "rules", rule: "size" });
  });

  it("AC-F038-1 the rules read research too: a region or a negative keyword found on the site", async () => {
    const region = await researchSetUp({ location: "Berlin, Germany" });
    await researched(region);
    expect((await fitRecordOf(region.workspaceId, region.companyId)).row).toMatchObject({
      rule: "region",
    });
    const negative = await researchSetUp();
    await researched(negative, {
      summary: { value: "Debt recovery for agencies and their clients." },
    });
    expect((await fitRecordOf(negative.workspaceId, negative.companyId)).row).toMatchObject({
      rule: "disqualifier",
      reason: "Mentions “debt recovery”.",
    });
  });

  it("AC-F037-4 a site nobody could read is not scored, yet the rules still apply", async () => {
    const thin = await researchSetUp();
    web.block(thin.domain, 403);
    await researched(thin);
    expect((await fitRecordOf(thin.workspaceId, thin.companyId)).row).toMatchObject({
      status: "unscored",
      reason: "Research was thin (blocked); a person reviews it first.",
    });
    const small = await researchSetUp({ employees: 4 });
    web.block(small.domain, 403);
    await researched(small);
    expect((await fitRecordOf(small.workspaceId, small.companyId)).row).toMatchObject({
      status: "rejected",
      rule: "size",
    });
  });

  it("CL-EVENT-03 the same answers arriving again change nothing and emit nothing more", async () => {
    const setUp = await researchSetUp();
    await researched(setUp);
    await settle(setUp, true);
    expect((await fitRecordOf(setUp.workspaceId, setUp.companyId)).events).toHaveLength(1);
  });
});
