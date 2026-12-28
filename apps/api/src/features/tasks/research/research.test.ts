// CR-185: a company is researched by the workspace's agents: the pages are saved, an agent fills in the persona's
// form, and the product decides from the checked answers whether it fits.
import { companies, contacts, eq } from "@ce/db";
import { describe, expect, it } from "vitest";
import { researchOf, web } from "../../../workflows/research/fixtures/research.ts";
import {
  answers,
  ASKING,
  fitFor,
  research,
  researchedAs,
  settle,
  study,
  type Study,
  taskRows,
  useResearchTasks,
} from "../fixtures/research.ts";
import { takeWork } from "../fixtures/replies.ts";
import { db, decide, publish } from "../fixtures/tasks-api.ts";

useResearchTasks();

const typesOf = (events: { type: string }[]) => events.map(({ type }) => type);

/** What the company is called, once set to `name` when one (or none) is given. */
async function nameOf({ workspaceId, companyId }: Study, name?: string | null) {
  const workspace = db().forWorkspace(workspaceId);
  const own = eq(companies.id, companyId);
  if (name !== undefined)
    await workspace
      .unitOfWork()
      .add(workspace.update(companies, { name }, own))
      .commit();
  const [row] = await workspace.select(companies, { where: own, limit: 1 });
  return row?.name;
}

describe("a company an agent researches", () => {
  it("CR-185 becomes one task with the persona's questions and the saved pages in it", async () => {
    const each = await study();
    await research(each);
    const { brief, events } = await researchOf(each.workspaceId, each.companyId);
    expect(brief).toMatchObject({ status: "waiting", savedRun: null });
    expect(typesOf(events)).toContain("research.handed_over");
    await settle(each, true);
    const [row, ...others] = await taskRows(each.workspaceId);
    expect(others).toEqual([]);
    expect(row).toMatchObject({ status: "open", companyId: each.companyId, runId: brief?.runId });

    const { work } = await takeWork(each.person);
    expect(work.type).toBe("Research a company");
    expect(work.fields.map(({ name }) => name)).toEqual([
      "rules_out_1",
      "must_have_1",
      "must_have_2",
      "summary",
      "what_they_do",
      "who_they_serve",
      "team_size",
      "locations",
      "hiring",
      "tools",
      "people",
      "findings",
      "people_from_tools",
      "company_name",
      "time_zone",
      "signal_1",
    ]);
    expect(work.material).toContain('<untrusted label="page 2">');
    expect(work.material).toContain("Now hiring: Billing Coordinator.");
    expect(work.material).toContain("Job titles to look for: Head of Finance");
  });

  it("CR-185 its checked answers become the brief, the quotes and the fit", async () => {
    const each = await study();
    const { runId } = await research(each);
    const asked = web.requested.length;
    const outcome = await researchedAs(each, answers(each));
    expect(outcome.code, outcome.message).toBe("task.accepted");
    const { brief, evidence, events } = await researchOf(each.workspaceId, each.companyId);
    expect(brief).toMatchObject({
      status: "completed",
      runId,
      thinReason: null,
      brief: "A creative studio in Leeds and Austin on monthly retainers.",
      provider: "agent",
      promptVersion: "research_company.v1",
      facts: {
        teamSize: "about 60 people",
        hiring: ["Billing Coordinator"],
        signals: ["Hiring for accounts receivable, billing or collections"],
      },
    });
    expect(evidence.map(({ supports }) => supports)).toEqual([
      "signals",
      "must_have",
      "must_have",
      "team_size",
      "hiring",
    ]);
    expect(evidence.every(({ pageHash }) => pageHash !== "")).toBe(true);
    expect(typesOf(events)).toEqual([
      "research.started",
      "research.handed_over",
      "company.scored",
      "research.completed",
    ]);
    expect(await fitFor(each)).toMatchObject({ status: "accepted", source: "answers", rule: null });
    // The site was read once, before the agent.
    expect(web.requested).toHaveLength(asked);
  });

  it("CR-185 the same event delivered twice changes nothing", async () => {
    const each = await study();
    await research(each);
    await researchedAs(each, answers(each));
    const before = await researchOf(each.workspaceId, each.companyId);
    await settle(each, true);
    const after = await researchOf(each.workspaceId, each.companyId);
    expect(typesOf(after.events)).toEqual(typesOf(before.events));
    expect(await taskRows(each.workspaceId)).toHaveLength(1);
  });

  it("CR-185 what rules it out ends the work early and turns it away", async () => {
    const each = await study({
      ...ASKING,
      disqualifiers: { values: ["They sell to other studios", "They run retainers"], why: null },
    });
    await research(each);
    const outcome = await researchedAs(each, [
      { name: "summary", value: "A creative studio on monthly retainers." },
      {
        name: "rules_out_2",
        value: true,
        source_url: `https://${each.domain}/services`,
        quote: "We run monthly retainers for 120+ brands",
      },
    ]);
    expect(outcome.code, outcome.message).toBe("task.accepted");
    expect(await fitFor(each)).toMatchObject({
      status: "rejected",
      source: "answers",
      rule: "disqualifier",
    });
    expect(await db().forWorkspace(each.workspaceId).select(contacts)).toEqual([]);
  });

  it("CR-185 a must-have the pages deny turns it away", async () => {
    const each = await study();
    await research(each);
    const no = {
      value: false,
      source_url: `https://${each.domain}/services`,
      quote: "Retainers start at three months",
    };
    await researchedAs(each, answers(each, { must_have_2: no }));
    const fit = await fitFor(each);
    expect(fit).toMatchObject({ status: "rejected", source: "answers", rule: "must_have" });
    expect(fit?.reason).toContain("Bills its clients every month");
  });

  it("CR-185 a question left open is sent back, by name", async () => {
    const each = await study();
    await research(each);
    const outcome = await researchedAs(
      each,
      answers(each, { rules_out_1: null, must_have_2: null }),
    );
    expect(outcome.code).toBe("task.result_needs_fixing");
    expect(outcome.fields?.map(({ name, code }) => [name, code])).toEqual([
      ["rules_out_1", "missing"],
      ["must_have_2", "missing"],
    ]);
    expect(await fitFor(each)).toBeNull();
  });

  it("CR-185 only people their page names are taken, and one becomes a contact, with the time zone given", async () => {
    const each = await study();
    await nameOf(each, null);
    await research(each);
    const page = `https://${each.domain}/team`;
    publish(page, "<p>Dana Whitfield, Head of Finance</p>");
    const { worker, task } = await takeWork(each.person);
    const people = (name: string, title = "Head of Finance") => ({
      name: "people",
      value: [{ name, title, page, address: "" }],
    });
    const made = await worker.result(task, [...answers(each), people("Robin Fable")]);
    expect(made).toMatchObject({
      code: "task.result_needs_fixing",
      fields: [{ name: "people", code: "quote_not_on_page", sent: "Robin Fable" }],
    });
    const zone = (value: string) => ({ name: "time_zone", value });
    // Nobody would hear that contact finding leaves out a title the persona does not look for.
    const place = await worker.result(task, [people("Dana Whitfield", "Gardener"), zone("Leeds")]);
    expect(place).toMatchObject({
      code: "task.result_needs_fixing",
      fields: [
        { name: "time_zone", code: "breaks_rule", sent: "Leeds" },
        { name: "people", code: "breaks_rule", sent: "Dana Whitfield, Gardener" },
      ],
    });
    const called = { name: "company_name", value: " Kiln and Co " };
    const right = await worker.result(task, [
      people("Dana Whitfield"),
      zone("Europe/London"),
      called,
    ]);
    expect(right.code, right.message).toBe("task.accepted");
    await settle(each);
    const rows = await db().forWorkspace(each.workspaceId).select(contacts);
    expect(rows.map(({ name, title, timeZone }) => [name, title, timeZone])).toEqual([
      ["Dana Whitfield", "Head of Finance", "Europe/London"],
    ]);
    expect(await nameOf(each)).toBe("Kiln and Co");
  });
});

describe("people a tool of the agent's own found", () => {
  it("CR-250 names what is wrong with them all at once, and takes the right ones", async () => {
    const each = await study();
    await research(each);
    const { worker, task } = await takeWork(each.person);
    const found = (over: Record<string, string>) => ({
      name: "people_from_tools",
      value: [
        {
          name: "Dana Whitfield",
          title: "Head of Finance",
          address: `dana@${each.domain}`,
          tool: "Hunter",
          ...over,
        },
      ],
    });
    const sent = async (over: Record<string, string>) =>
      (await worker.result(task, [...answers(each), found(over)])).fields?.map(
        ({ name, code }) => `${name} ${code}`,
      );
    const refused = ["people_from_tools breaks_rule"];
    expect(await sent({ address: "dana@elsewhere.example" })).toEqual(refused);
    expect(await sent({ title: "Gardener", tool: "" })).toEqual(refused);
    // On the last try the wrong ones are left out, and the task is not lost.
    const last = await worker.result(task, [found({ address: `info@${each.domain}` })]);
    expect(last.code, last.message).toBe("task.accepted");
    await settle(each);
    expect(await db().forWorkspace(each.workspaceId).select(contacts)).toEqual([]);
  });
});

describe("a company nobody can decide on from its pages", () => {
  const unknown = { must_have_2: { not_found: true } };

  it("CR-185 waits for a person, who lets it through", async () => {
    const each = await study();
    await research(each);
    expect((await researchedAs(each, answers(each, unknown))).code).toBe(
      "task.waiting_for_approval",
    );
    expect(await fitFor(each)).toBeNull();
    const [task] = await taskRows(each.workspaceId);
    await decide(each.person, task?.id ?? "", "approve");
    await settle(each);
    expect(await fitFor(each)).toMatchObject({ status: "accepted", source: "answers" });
  });

  it("CR-185 or turns it down with a reason, which is the reason of the fit", async () => {
    const each = await study();
    await research(each);
    await researchedAs(each, answers(each, unknown));
    const [task] = await taskRows(each.workspaceId);
    await decide(each.person, task?.id ?? "", "reject", "They bill by project.");
    await settle(each);
    const fit = await fitFor(each);
    expect(fit).toMatchObject({ status: "rejected", source: "answers" });
    expect(fit?.reason).toBe("A person turned it down: They bill by project.");
    expect((await researchOf(each.workspaceId, each.companyId)).brief?.status).toBe("completed");
  });
});
