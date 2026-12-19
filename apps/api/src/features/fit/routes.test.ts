// T-049: the fit API. Rejected companies keep their reason and a person can
// move one back (AC-F038-3); reading needs resources.read, moving back
// campaigns.launch.
import { FIT_PAGE_SIZE } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { fitScores } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  clock,
  db,
  extraction,
  fitAnswer,
  fitRecordOf,
  member,
  provisionedWorkspace,
  researched,
  researchSetUp,
  send,
  server,
  useResearch,
} from "./fixtures/fit.ts";

useResearch();

interface FitAnswer {
  companyId: string;
  status: string;
  source: string;
  score: number | null;
  rule: string | null;
  reason: string;
  movedBackBy: string | null;
  movedBackAt: number | null;
}

describe("/v1/fit", () => {
  it("AC-F038-3 a rejected company keeps its reason and a person moves it back", async () => {
    const setUp = await researchSetUp();
    server.reply({ content: extraction() });
    server.reply({ match: /^The persona:/, content: fitAnswer(41, "Mostly one-off projects.") });
    await researched(setUp);
    const as = member(setUp.workspaceId);

    const list = await send("GET", "/v1/fit/rejected", as);
    expect(list.status).toBe(200);
    const page = await list.json<{ items: FitAnswer[]; next: string | null }>();
    expect(page).toMatchObject({
      items: [
        {
          companyId: setUp.companyId,
          status: "rejected",
          score: 41,
          // Named for the list (CR-139); this member cannot see the persona.
          companyName: "Northwind Studio",
          companyDomain: setUp.domain,
          personaName: null,
        },
      ],
      next: null,
    });
    // The persona is its writer's own: only they see its name.
    const writer = { workspaceId: setUp.workspaceId, userId: setUp.persona.actor };
    const theirs = await send("GET", "/v1/fit/rejected", writer);
    expect((await theirs.json<{ items: { personaName: string | null }[] }>()).items).toMatchObject([
      { personaName: "Agency finance lead" },
    ]);
    expect(page.items[0]?.reason).toBe("Mostly one-off projects.");

    const moved = await send("POST", `/v1/fit/${setUp.companyId}/move-back`, as);
    expect(moved.status).toBe(200);
    expect(await moved.json<FitAnswer>()).toMatchObject({
      status: "accepted",
      source: "person",
      score: 41,
      reason: "Mostly one-off projects.",
      movedBackBy: as.userId,
      movedBackAt: expect.any(Number) as unknown,
    });
    const { events } = await fitRecordOf(setUp.workspaceId, setUp.companyId);
    expect(events.find((event) => event.payload["source"] === "person")).toMatchObject({
      payload: { status: "accepted", source: "person", runId: null, score: 41 },
      actor: as.userId,
    });
    // It leaves the rejected list; moving it again is refused.
    const after = await send("GET", "/v1/fit/rejected", as);
    expect((await after.json<{ items: FitAnswer[] }>()).items).toEqual([]);
    const again = await send("POST", `/v1/fit/${setUp.companyId}/move-back`, as);
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ error: { code: "fit.not_rejected" } });
    const read = await send("GET", `/v1/fit/${setUp.companyId}`, as);
    expect(await read.json<FitAnswer>()).toMatchObject({ status: "accepted", source: "person" });
  });

  it("AC-F038-3 pages the rejected list, newest company first, and answers 404 for a company never scored", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const data = db();
    const workspace = data.forWorkspace(workspaceId);
    const ids = Array.from({ length: FIT_PAGE_SIZE + 1 }, () => newId("co"));
    const row = (companyId: string, status: "rejected" | "accepted") => ({
      companyId,
      personaId: newId("prs"),
      personaVersion: 1,
      runId: newId("cor"),
      status,
      source: "rules" as const,
      score: null,
      threshold: 60,
      rule: "region",
      reason: "Based in Germany, outside US.",
      model: null,
      provider: null,
      promptVersion: null,
      scoredAt: clock.now(),
      movedBackBy: null,
      movedBackAt: null,
    });
    // Five rows per insert keep each statement under D1's bound-parameter limit.
    const rows = [...ids.map((id) => row(id, "rejected")), row(newId("co"), "accepted")];
    await data.batch(
      Array.from({ length: Math.ceil(rows.length / 5) }, (_, at) =>
        workspace.insert(fitScores, rows.slice(at * 5, at * 5 + 5)),
      ),
    );
    const as = member(workspaceId);
    const first = await (
      await send("GET", "/v1/fit/rejected", as)
    ).json<{
      items: FitAnswer[];
      next: string | null;
    }>();
    const newest = [...ids].sort().reverse();
    expect(first.items.map((item) => item.companyId)).toEqual(newest.slice(0, FIT_PAGE_SIZE));
    expect(first.items[0]).toMatchObject({
      rule: "region",
      reason: "Based in Germany, outside US.",
    });
    const second = await (
      await send("GET", `/v1/fit/rejected?before=${String(first.next)}`, as)
    ).json<{ items: FitAnswer[]; next: string | null }>();
    expect(second).toEqual({
      items: [expect.objectContaining({ companyId: newest.at(-1) })],
      next: null,
    });

    const unknown = newId("co");
    expect((await send("GET", `/v1/fit/${unknown}`, as)).status).toBe(404);
    expect((await send("POST", `/v1/fit/${unknown}/move-back`, as)).status).toBe(404);
  });

  it("CL-SEC-01 reading needs resources.read and moving back campaigns.launch", async () => {
    const { workspaceId } = await provisionedWorkspace();
    const as = member(workspaceId);
    const companyId = newId("co");
    expect((await send("GET", "/v1/fit/rejected", { ...as, deny: "resources.read" })).status).toBe(
      403,
    );
    expect(
      (await send("POST", `/v1/fit/${companyId}/move-back`, { ...as, deny: "campaigns.launch" }))
        .status,
    ).toBe(403);
  });
});
