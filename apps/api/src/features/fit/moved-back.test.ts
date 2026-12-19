// CR-139: a company a person moved back keeps their decision when it is
// researched again, so its contacts and angles reach review.
import { eq, researchBriefs } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  db,
  extraction,
  fitAnswer,
  fitRecordOf,
  member,
  researched,
  researchSetUp,
  send,
  server,
  useResearch,
} from "./fixtures/fit.ts";

useResearch();

const POLL_MS = 50;
const POLLS = 200;

/** The company's brief once its run is no longer running. */
async function finishedBrief(workspaceId: Parameters<typeof member>[0], companyId: string) {
  for (let poll = 0; poll < POLLS; poll += 1) {
    const [brief] = await db()
      .forWorkspace(workspaceId)
      .select(researchBriefs, { where: eq(researchBriefs.companyId, companyId) });
    if (brief !== undefined && brief.status !== "running") return brief;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  throw new Error("the run did not finish");
}

describe("a moved-back company researched again", () => {
  it("CR-139 stays accepted by the person under the new run", async () => {
    const setUp = await researchSetUp();
    server.reply({ content: extraction() });
    server.reply({ match: /^The persona:/, content: fitAnswer(41, "Mostly one-off projects.") });
    const first = await researched(setUp);
    const as = member(setUp.workspaceId);
    // Moving it back researches it again; the model would reject it again.
    server.reply({ content: extraction() });
    server.reply({ match: /^The persona:/, content: fitAnswer(41, "Mostly one-off projects.") });
    expect((await send("POST", `/v1/fit/${setUp.companyId}/move-back`, as)).status).toBe(200);
    const brief = await finishedBrief(setUp.workspaceId, setUp.companyId);
    expect(brief.runId).not.toBe(first.params.runId);
    const { row } = await fitRecordOf(setUp.workspaceId, setUp.companyId);
    expect(row).toMatchObject({
      status: "accepted",
      source: "person",
      runId: brief.runId,
      movedBackBy: as.userId,
    });
  });
});
