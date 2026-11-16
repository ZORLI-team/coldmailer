// T-049: fit scoring as a step of the ResearchWorkflow, run locally by the
// Workers runtime: the persona's hard rules first, then the fake model
// server's score against the persona's threshold, saved with
// company.scored. No real host or model is reached.
import { FIT_THRESHOLD_DEFAULT } from "@ce/core/constants";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { researchContextOn } from "../../workflows/research/deps.ts";
import {
  extraction,
  fitAnswer,
  fitRecordOf,
  researched,
  researchSetUp,
  server,
  useResearch,
  web,
} from "./fixtures/fit.ts";
import { FIT_SCORE_PROMPT_VERSION } from "./prompts/score-v1.ts";
import { scoreFit } from "./research-step.ts";

useResearch();

const FIT_PROMPT = /^The persona:/;

describe("fit scoring in the research run", () => {
  it("AC-F038-2 the model scores the researched company with a reason, against the persona's threshold", async () => {
    const setUp = await researchSetUp({ employees: 60, location: "Leeds, UK" });
    server.reply({ content: extraction() });
    server.reply({ match: FIT_PROMPT, content: fitAnswer(82) });
    const { params, output } = await researched(setUp);
    expect(output).toEqual({ status: "completed", reason: null });

    const { row, events } = await fitRecordOf(setUp.workspaceId, setUp.companyId);
    expect(row).toMatchObject({
      status: "accepted",
      source: "model",
      score: 82,
      threshold: FIT_THRESHOLD_DEFAULT,
      rule: null,
      reason: "Agency on monthly retainers, hiring billing.",
      runId: params.runId,
      personaVersion: setUp.persona.version,
      promptVersion: FIT_SCORE_PROMPT_VERSION,
      provider: "workers-ai",
    });
    expect(events).toEqual([
      {
        payload: {
          companyId: setUp.companyId,
          personaId: setUp.persona.id,
          personaVersion: setUp.persona.version,
          runId: params.runId,
          status: "accepted",
          source: "model",
          score: 82,
          threshold: FIT_THRESHOLD_DEFAULT,
          rule: null,
        },
        actor: setUp.persona.actor,
        correlationId: params.correlationId,
      },
    ]);
    // The prompt names the persona and quotes what research wrote as untrusted data.
    const call = server.calls.find((each) => FIT_PROMPT.test(each.prompt));
    expect(call?.prompt).toContain("The persona: Agency finance lead.");
    expect(call?.prompt).toContain("Words that mark a company to skip: debt recovery");
    expect(call?.prompt).toMatch(/<untrusted label="company">[^<]*Brief: Creative studio/);
  });

  it("AC-F038-2 a score under the persona's threshold rejects the company, keeping the reason", async () => {
    const setUp = await researchSetUp();
    server.reply({ content: extraction() });
    server.reply({
      match: FIT_PROMPT,
      content: fitAnswer(FIT_THRESHOLD_DEFAULT - 1, "No sign of retainers."),
    });
    await researched(setUp);
    const { row, events } = await fitRecordOf(setUp.workspaceId, setUp.companyId);
    expect(row).toMatchObject({ status: "rejected", score: 59, reason: "No sign of retainers." });
    expect(events.map((event) => event.payload["status"])).toEqual(["rejected"]);
  });

  it("AC-F038-1 a hard rule rejects the company before any model call is made for its fit", async () => {
    const setUp = await researchSetUp({ employees: 8 });
    server.reply({ content: extraction({ team_size: null }) });
    await researched(setUp);
    // Only the extraction asked the model; fit scoring did not.
    expect(server.calls.filter((each) => FIT_PROMPT.test(each.prompt))).toEqual([]);
    expect(server.calls).toHaveLength(1);
    const { row, events } = await fitRecordOf(setUp.workspaceId, setUp.companyId);
    expect(row).toMatchObject({
      status: "rejected",
      source: "rules",
      rule: "size",
      score: null,
      reason: "8 people, fewer than the 20 wanted.",
      model: null,
    });
    expect(events[0]?.payload).toMatchObject({ status: "rejected", source: "rules", rule: "size" });
  });

  it("AC-F038-1 the rules read research too: a region or a negative keyword found on the site", async () => {
    const region = await researchSetUp({ location: "Berlin, Germany" });
    server.reply({ content: extraction() });
    await researched(region);
    expect((await fitRecordOf(region.workspaceId, region.companyId)).row).toMatchObject({
      rule: "region",
    });
    const negative = await researchSetUp();
    server.reply({
      content: extraction({ what_they_do: "Debt recovery for agencies and their clients." }),
    });
    await researched(negative);
    expect((await fitRecordOf(negative.workspaceId, negative.companyId)).row).toMatchObject({
      rule: "disqualifier",
      reason: "Mentions “debt recovery”.",
    });
    expect(server.calls.filter((each) => FIT_PROMPT.test(each.prompt))).toEqual([]);
  });

  it("CL-AI-03 a model that answers out of shape twice leaves the company unscored, and research still completes", async () => {
    const setUp = await researchSetUp();
    server.reply({ content: extraction() });
    server.reply({ match: FIT_PROMPT, content: { score: 140, reason: "" }, times: 2 });
    const { output } = await researched(setUp);
    expect(output).toEqual({ status: "completed", reason: null });
    expect(server.calls.filter((each) => FIT_PROMPT.test(each.prompt))).toHaveLength(2);
    const { row, events } = await fitRecordOf(setUp.workspaceId, setUp.companyId);
    expect(row).toMatchObject({
      status: "unscored",
      score: null,
      reason: "The model could not score this company (model.invalid_output).",
    });
    expect(events).toEqual([]);
  });

  it("AC-F037-4 thin research is not scored by the model, yet the rules still apply", async () => {
    const thin = await researchSetUp();
    web.block(thin.domain, 403);
    await researched(thin);
    expect(server.calls).toEqual([]);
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

  it("CL-EVENT-03 the step run again for the same run changes nothing and emits nothing more", async () => {
    const setUp = await researchSetUp();
    server.reply({ content: extraction() });
    server.reply({ match: FIT_PROMPT, content: fitAnswer(75) });
    const { params } = await researched(setUp);
    const again = await scoreFit(researchContextOn(env, params), params, {
      thinReason: null,
      brief: "Anything",
      facts: null,
    });
    expect(again).toBeNull();
    expect((await fitRecordOf(setUp.workspaceId, setUp.companyId)).events).toHaveLength(1);
  });
});
