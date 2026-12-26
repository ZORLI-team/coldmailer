// CR-185: research by agents that is cancelled, done again, switched off or has nothing to read.
import { eq, evidence } from "@ce/db";
import { describe, expect, it } from "vitest";
import { researchOf, web } from "../../../workflows/research/fixtures/research.ts";
import {
  answers,
  fitFor,
  research,
  researchedAs,
  settle,
  study,
  taskRows,
  useResearchTasks,
} from "../fixtures/research.ts";
import { contextFor } from "../fixtures/rules.ts";
import {
  answerOf,
  db,
  decide,
  field,
  readTask,
  send,
  switchOff,
  typesFor,
} from "../fixtures/tasks-api.ts";
import { endUnasked } from "./finish.ts";

useResearchTasks();

const typesOf = (events: { type: string }[]) => events.map(({ type }) => type);

describe("research that takes another way", () => {
  it("CR-185 a cancelled task ends the run, and the company can be researched again", async () => {
    const each = await study();
    await research(each);
    const [task] = await taskRows(each.workspaceId);
    const { version } = await readTask(each.person, task?.id ?? "");
    await answerOf(
      send("POST", `/v1/tasks/${task?.id ?? ""}/decision`, each.person, {
        action: "cancel",
        version,
      }),
    );
    await settle(each);
    const { brief, events } = await researchOf(each.workspaceId, each.companyId);
    expect(brief).toMatchObject({ status: "stopped", failureReason: "task_cancelled" });
    expect(events.at(-1)).toMatchObject({
      type: "research.failed",
      payload: { reason: "task_cancelled" },
    });
    await research(each);
    expect(await taskRows(each.workspaceId)).toHaveLength(2);
  });

  it("CR-185 a reopened task gives the company a new brief and a new fit", async () => {
    const each = await study();
    await research(each);
    await researchedAs(each, answers(each));
    const [first] = await taskRows(each.workspaceId);
    await decide(each.person, first?.id ?? "", "reopen", "They bill by project, look again.");
    const no = {
      value: false,
      source_url: `https://${each.domain}/services`,
      quote: "Retainers start at three months",
    };
    await researchedAs(each, answers(each, { must_have_2: no }));
    expect(await fitFor(each)).toMatchObject({ status: "rejected", rule: "must_have" });
    const { brief, events } = await researchOf(each.workspaceId, each.companyId);
    expect(brief).toMatchObject({ status: "completed", run: 1 });
    expect(typesOf(events).filter((type) => type === "company.scored")).toHaveLength(2);
  });

  it("CR-185 a question the workspace added to the type is kept with the company", async () => {
    const each = await study();
    const type = (await typesFor(each.person)).find(({ key }) => key === "research_company");
    if (type === undefined) throw new Error("no such type");
    const { id, version } = type;
    const fields = [...type.fields, field("awards", { required: false, source: true })];
    await answerOf(send("PATCH", `/v1/task-types/${id}`, each.person, { version, fields }));
    await research(each);
    await researchedAs(each, [
      ...answers(each),
      {
        name: "awards",
        value: "none named",
        source_url: `https://${each.domain}/services`,
        quote: "a plain report of the work done",
      },
    ]);
    expect((await researchOf(each.workspaceId, each.companyId)).brief?.facts?.answers).toEqual([
      { name: "awards", value: "none named", url: `https://${each.domain}/services` },
    ]);
  });

  it("CR-185 a second run for the persona waits while an agent is at it", async () => {
    const each = await study();
    await research(each);
    await expect(research(each)).rejects.toMatchObject({ code: "research.already_running" });
  });

  it("CR-186 with the task type switched off no page is read, and the run says why", async () => {
    const each = await study();
    await switchOff(each.person, "research_company");
    await research(each);
    const { brief, events } = await researchOf(each.workspaceId, each.companyId);
    expect(brief).toMatchObject({ status: "stopped", failureReason: "switched_off" });
    expect(events.at(-1)).toMatchObject({
      type: "research.failed",
      payload: { reason: "switched_off" },
    });
    expect(web.requested).toEqual([]);
    expect(await taskRows(each.workspaceId)).toEqual([]);
  });

  it("CR-221 a run nobody could be asked about ends, so the company can be researched again", async () => {
    const each = await study();
    const { runId } = await research(each);
    await endUnasked(contextFor(each.workspaceId), { companyId: each.companyId, runId });
    const { brief, events } = await researchOf(each.workspaceId, each.companyId);
    expect(brief?.status).not.toBe("waiting");
    expect(events.at(-1)?.type).toBe("research.failed");
  });

  it("CR-221 what a person copied from a page is a fact a first email may use", async () => {
    const each = await study();
    await research(each);
    const [task] = await taskRows(each.workspaceId);
    const mine = await decide(each.person, task?.id ?? "", "do_it_myself");
    await answerOf(
      send("POST", `/v1/tasks/${mine.id}/finish`, each.person, {
        version: mine.version,
        fields: answers(each),
      }),
    );
    await settle(each);
    const kept = await db()
      .forWorkspace(each.workspaceId)
      .select(evidence, { where: eq(evidence.companyId, each.companyId) });
    expect(kept.map(({ snippet }) => snippet)).toContain("Every client gets one invoice a month");
  });

  it("CR-185 a site nobody can read makes no task", async () => {
    const each = await study();
    web.reset();
    await research(each);
    expect((await researchOf(each.workspaceId, each.companyId)).brief?.status).toBe("thin");
    expect(await taskRows(each.workspaceId)).toEqual([]);
  });
});
