// CR-185: the rules that add tasks, as a person writes them and as they run:
// each thing starts a rule once, within its daily limit, however many events
// arrive at the same moment.
import { newId } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import {
  contextFor,
  addCompany,
  addContact,
  content,
  rulesFor,
  type RuleView,
  runsOf,
  step,
  tasksOf,
  trigger,
  withRule,
} from "../fixtures/rules.ts";
import {
  ANSWER,
  answerOf,
  clock,
  decide,
  minute,
  readTask,
  refusedWith,
  send,
  team,
  typesFor,
  useTasksApi,
  Worker,
} from "../fixtures/tasks-api.ts";
import { runRules } from "./run.ts";

useTasksApi();

describe("writing rules", () => {
  it("CR-185 every workspace starts with ready-made rules, all switched off, once", async () => {
    const { person } = await team();
    const [first, second] = await Promise.all([rulesFor(person), rulesFor(person)]);
    expect(first.map(({ key }) => key).sort()).toEqual([
      "check_before_follow_up",
      "find_someone_else",
      "find_the_answer",
      "find_the_right_person",
      "make_what_they_ask_for",
      "prepare_a_meeting",
    ]);
    expect(second.length).toBe(first.length);
    expect(first.some(({ on }) => on)).toBe(false);
  });

  it("CR-185 a rule is changed from the version that was read, and removed for good", async () => {
    const { person } = await team();
    const [rule] = await rulesFor(person);
    const path = `/v1/task-rules/${rule?.id ?? ""}`;
    const on = await answerOf<RuleView>(send("PATCH", path, person, { version: 1, on: true }));
    expect(on).toMatchObject({ on: true, version: 2, today: 0, last: null });
    const late = send("PATCH", path, person, { version: 1, name: "Mine" });
    expect((await refusedWith(late, 409)).code).toBe("task_rule.changed");
    await answerOf(send("PATCH", path, person, { version: 2, remove: true }));
    expect((await rulesFor(person)).map(({ id }) => id)).not.toContain(rule?.id);
    const gone = send("PATCH", path, person, { version: 3, on: true });
    expect((await refusedWith(gone, 404)).code).toBe("task_rule.not_found");
  });

  it("CR-185 a rule that cannot run is refused with every problem named", async () => {
    const { person } = await team();
    const types = await typesFor(person);
    const [lookup, answers] = ["look_something_up", "answer_reply"].map(
      (key) => types.find((type) => type.key === key)?.id ?? "",
    );
    const body = content(lookup ?? "", {
      labels: ["Interested"],
      answerWaitsHours: 4,
      steps: [step(lookup ?? "", { after: [1] }), step(answers ?? ""), step(newId("tty"))],
    });
    const refused = await refusedWith(send("POST", "/v1/task-rules", person, body), 422);
    expect(refused.code).toBe("task_rule.invalid");
    expect(refused.details["issues"]).toEqual([
      "labels: only a rule that starts with a reply can ask for a label",
      "answerWaitsHours: only a rule that starts with a reply has an answer that can wait",
      "steps[0].after: a step can only wait for steps before it",
      "steps[1].typeId: these tasks come with a reply by themselves; choose another type",
      "steps[2].typeId: there is no such task type",
    ]);
  });
});

describe("a rule that runs", () => {
  it("CR-185 adds its tasks with the names filled in, each with the ones it waits for", async () => {
    const { workspaceId, person, rule, typeId } = await withRule();
    const path = `/v1/task-rules/${rule.id}`;
    const steps = [
      step(typeId),
      step(typeId, { title: "Compare with {company}", after: [0] }),
      step(typeId, { title: "Call {person} about {label}", after: [0, 1], userId: "usr_sam" }),
    ];
    await answerOf(send("PATCH", path, person, { version: 1, steps }));
    const companyId = await addCompany(workspaceId, "Northwind");
    const contactId = await addContact(workspaceId, companyId, "Priya Shah");
    const context = contextFor(workspaceId);
    await runRules(context, trigger({ companyId, contactId, date: "2027-01-31" }));

    const [first, second, third] = await tasksOf(workspaceId);
    expect(first).toMatchObject({
      title: "Check Northwind",
      details: "Read what Priya Shah wrote on 2027-01-31.",
      status: "open",
      createdBy: "system",
      ruleId: rule.id,
    });
    expect(second).toMatchObject({
      title: "Compare with Northwind",
      blockedReason: "waits_for_task",
    });
    const read = await readTask(person, third?.id ?? "");
    expect(read).toMatchObject({
      title: "Call Priya Shah about a reply",
      rule: { id: rule.id, name: "Check a company that fits" },
      waitsFor: [{ id: first?.id }, { id: second?.id }],
    });

    // The last one is a person's, so no agent gets it when its turn comes.
    const agent = new Worker(person);
    for (const title of ["Check Northwind", "Compare with Northwind"]) {
      const taken = await agent.take();
      expect((await readTask(person, taken.id)).title).toBe(title);
      expect((await agent.result(taken, [ANSWER])).code).toBe("task.accepted");
      await minute();
    }
    expect(await readTask(person, third?.id ?? "")).toMatchObject({
      status: "blocked",
      blockedReason: "person",
      userId: "usr_sam",
      group: "needs_you",
    });
  });

  it("CR-185 the same thing starts it once, even when it is handled many times at once", async () => {
    const { workspaceId } = await withRule();
    const companyId = await addCompany(workspaceId, "Northwind");
    const same = trigger({ companyId });
    await Promise.all(Array.from({ length: 8 }, () => runRules(contextFor(workspaceId), same)));
    await runRules(contextFor(workspaceId), same);
    expect(await tasksOf(workspaceId)).toHaveLength(1);
    const [run, ...others] = await runsOf(workspaceId);
    expect(others).toEqual([]);
    expect(run).toMatchObject({ outcome: "added", taskIds: [expect.any(String)] });
  });

  it("CR-185 its daily limit holds when many events arrive at the same moment, and ends after a day", async () => {
    const { workspaceId, person } = await withRule({ perDay: 3 });
    await Promise.all(
      Array.from({ length: 12 }, () =>
        runRules(contextFor(workspaceId), trigger({ cause: newId("co") })),
      ),
    );
    expect(await tasksOf(workspaceId)).toHaveLength(3);
    const outcomes = (await runsOf(workspaceId)).map(({ outcome }) => outcome).sort();
    expect(outcomes).toEqual([
      ...Array.from({ length: 3 }, () => "added"),
      ...Array.from({ length: 9 }, () => "daily_limit"),
    ]);
    const rule = (await rulesFor(person)).find(({ on }) => on);
    expect(rule?.today).toBe(3);
    expect(rule?.last).not.toBeNull();

    clock.advance(MS_PER_DAY + 1);
    await runRules(contextFor(workspaceId), trigger({ cause: newId("co") }));
    expect(await tasksOf(workspaceId)).toHaveLength(4);
  });

  it("CR-185 adds nothing more for a company while its last task there is unfinished", async () => {
    const { workspaceId, person } = await withRule();
    const companyId = await addCompany(workspaceId, "Northwind");
    const run = () => runRules(contextFor(workspaceId), trigger({ companyId, cause: newId("co") }));
    await run();
    const [ran] = await run();
    const [only, ...others] = await tasksOf(workspaceId);
    expect(others).toEqual([]);
    // What is still open is what an answer would wait for.
    expect(ran?.taskIds).toEqual([only?.id]);
    await decide(person, only?.id ?? "", "cancel");
    await run();
    expect(await tasksOf(workspaceId)).toHaveLength(2);
  });

  it("CR-185 looks only at the personas and campaigns it names, and not at all when off", async () => {
    const [mine, other] = [newId("prs"), newId("prs")];
    const { workspaceId, person, rule } = await withRule({ personaIds: [mine] });
    const run = (personaId: string | null) =>
      runRules(contextFor(workspaceId), trigger({ personaId, cause: newId("co") }));
    await run(other);
    await run(null);
    expect(await tasksOf(workspaceId)).toEqual([]);
    await run(mine);
    expect(await tasksOf(workspaceId)).toHaveLength(1);
    await answerOf(send("PATCH", `/v1/task-rules/${rule.id}`, person, { version: 1, on: false }));
    await run(mine);
    expect(await tasksOf(workspaceId)).toHaveLength(1);
  });

  it("CR-185 says why it added nothing when its type is switched off", async () => {
    const { workspaceId, person, typeId } = await withRule();
    await answerOf(send("PATCH", `/v1/task-types/${typeId}`, person, { version: 1, on: false }));
    await runRules(contextFor(workspaceId), trigger());
    expect(await tasksOf(workspaceId)).toEqual([]);
    expect((await rulesFor(person)).find(({ on }) => on)?.last?.outcome).toBe("type_off");
  });
});
