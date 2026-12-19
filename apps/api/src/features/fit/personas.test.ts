// CR-139: research and fit are kept per persona. A second persona's run of
// the same company keeps the first persona's brief and fit, so neither
// persona's review queue loses the company and neither asks for it again.
import { newId } from "@ce/core/ids";
import { companies, eq, fitScores, researchBriefs } from "@ce/db";
import { introspectWorkflowInstance } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { starter } from "../../workflows/research/fixtures/research.ts";
import { startResearch } from "../../workflows/research/start.ts";
import { latestSavedBrief } from "../../workflows/research/store.ts";
import { waitingFilter } from "../review/research/store.ts";
import { fitOf } from "./store.ts";
import {
  db,
  extraction,
  fitAnswer,
  personaIn,
  researched,
  researchSetUp,
  server,
  useResearch,
} from "./fixtures/fit.ts";

useResearch();

const FIT_PROMPT = /^The persona:/;

describe("research and fit per persona", () => {
  it("CR-139 a second persona's run keeps the first persona's brief and fit", async () => {
    const setUp = await researchSetUp();
    server.reply({ content: extraction() });
    server.reply({ match: FIT_PROMPT, content: fitAnswer(82) });
    const first = await researched(setUp);

    const other = await personaIn(setUp.workspaceId, ["Services page"]);
    server.reply({ content: extraction() });
    server.reply({ match: FIT_PROMPT, content: fitAnswer(20, "Not a retainer business.") });
    const params = await startResearch(starter(), {
      workspaceId: setUp.workspaceId,
      companyId: setUp.companyId,
      personaId: other.id,
      actor: other.actor,
      correlationId: newId("cor"),
    });
    const instance = await introspectWorkflowInstance(env.RESEARCH_WORKFLOW, params.runId);
    await instance.waitForStatus("complete");

    const workspace = db().forWorkspace(setUp.workspaceId);
    const briefs = await workspace.select(researchBriefs, {
      where: eq(researchBriefs.companyId, setUp.companyId),
    });
    expect(briefs.map((brief) => [brief.personaId, brief.run, brief.status]).sort()).toEqual(
      [
        [setUp.persona.id, 1, "completed"],
        [other.id, 2, "completed"],
      ].sort(),
    );
    const fits = await workspace.select(fitScores, {
      where: eq(fitScores.companyId, setUp.companyId),
    });
    expect(fits).toHaveLength(2);
    expect(await fitOf(workspace, setUp.companyId, setUp.persona.id)).toMatchObject({
      status: "accepted",
      score: 82,
      runId: first.params.runId,
    });
    expect(await fitOf(workspace, setUp.companyId, other.id)).toMatchObject({
      status: "rejected",
      score: 20,
      runId: params.runId,
    });
    // Neither persona waits for the company again.
    for (const persona of [setUp.persona, other]) {
      const [brief] = await workspace.select(researchBriefs, {
        where: eq(researchBriefs.personaId, persona.id),
      });
      const waiting = await workspace.select(companies, {
        where: waitingFilter(workspace, persona.id, brief?.personaVersion ?? 0),
      });
      expect(waiting.map((row) => row.id)).not.toContain(setUp.companyId);
    }
    // Drafts read the brief saved last, whichever persona's run saved it.
    expect((await latestSavedBrief(workspace, setUp.companyId))?.runId).toBe(params.runId);
  });
});
