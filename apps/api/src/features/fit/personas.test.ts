// CR-139: research and fit are kept per persona. A second persona's run of
// the same company keeps the first persona's brief and fit, so neither
// persona's review queue loses the company and neither asks for it again.
import { companies, eq, fitScores, researchBriefs } from "@ce/db";
import { describe, expect, it } from "vitest";
import { latestSavedBrief } from "../../workflows/research/store.ts";
import { waitingFilter } from "../review/research/store.ts";
import { fitOf } from "./store.ts";
import {
  db,
  personaIn,
  researched,
  researchSetUp,
  TURNED_AWAY,
  useResearch,
} from "./fixtures/fit.ts";

useResearch();

describe("research and fit per persona", () => {
  it("CR-139 a second persona's run keeps the first persona's brief and fit", async () => {
    const setUp = await researchSetUp();
    const first = await researched(setUp);

    const other = await personaIn(setUp.workspaceId, ["Services page"]);
    const { params } = await researched({ ...setUp, persona: other }, TURNED_AWAY(setUp));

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
      runId: first.params.runId,
    });
    expect(await fitOf(workspace, setUp.companyId, other.id)).toMatchObject({
      status: "rejected",
      rule: "must_have",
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
