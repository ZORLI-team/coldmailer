// CR-185: results. All problems come back at once, what passes is kept, a
// result counts once, and a person has the last word on what needs approval.
import { outboxEvents, taskHistory } from "@ce/db";
import { describe, expect, it } from "vitest";
import {
  addTask,
  ANSWER,
  answerOf,
  asked,
  decide,
  field,
  PAGE,
  publish,
  readTask,
  refusedWith,
  rowsOf,
  send,
  team,
  useTasksApi,
  Worker,
} from "./fixtures/tasks-api.ts";

useTasksApi();
const LINK = "https://demo.example.com/1";
const MADE = [
  { name: "link", value: LINK },
  { name: "title", value: "A demo page" },
];

describe("handing in a result", () => {
  it("CR-185 lists every wrong field at once and keeps the good ones", async () => {
    const { person } = await team();
    const fields = [
      field("city"),
      field("size", { source: true }),
      field("kind", { kind: "choice", options: ["Shop", "Clinic"] }),
      field("site", { kind: "link" }),
    ];
    const { id } = await addTask(person, { fields });
    const worker = new Worker(person);
    const task = await worker.take();
    publish("https://gone.example.com/", 404);
    const outcome = await worker.result(task, [
      { name: "city", value: "Lyon" },
      { name: "size", value: "40", source_url: PAGE, quote: "a team of 40" },
      { name: "kind", value: "Bank" },
      { name: "site", value: "https://gone.example.com/" },
      { name: "colour", value: "red" },
    ]);
    expect(outcome).toMatchObject({
      ok: false,
      code: "task.result_needs_fixing",
      next_step: "fix_and_resend",
      task: { status: "taken", tries_left: 2 },
    });
    expect(outcome.fields?.map(({ name, code }) => [name, code])).toEqual([
      ["size", "quote_not_on_page"],
      ["kind", "not_in_list"],
      ["site", "link_does_not_open"],
      ["colour", "unknown_field"],
    ]);
    expect(outcome.message).toContain("1 of 4 fields are saved.");
    expect((await readTask(person, id)).answers["city"]?.value).toBe("Lyon");
    publish("https://there.example.com/", "<p>Hi</p>");
    const fixed = await worker.result(task, [
      { name: "size", value: "12", source_url: PAGE, quote: "A team of 12" },
      { name: "kind", value: "shop" },
      { name: "site", value: "https://there.example.com/" },
    ]);
    expect(fixed.code).toBe("task.accepted");
    expect((await readTask(person, id)).answers).toMatchObject({
      city: { value: "Lyon", checked: null },
      size: { value: "12", checked: true },
      kind: { value: "Shop" },
    });
  });

  it("CR-185 says which required field is missing, and keeps the task", async () => {
    const { person } = await team();
    await addTask(person);
    const worker = new Worker(person);
    const outcome = await worker.result(await worker.take(), []);
    expect(outcome.fields).toEqual([
      { name: "answer", code: "missing", sent: null, expected: "Answer: this field is required" },
    ]);
  });

  it("CR-185 counts the same result once", async () => {
    const { workspaceId, person } = await team();
    await addTask(person);
    const worker = new Worker(person);
    const task = await worker.take();
    const both = await Promise.all([worker.result(task, [ANSWER]), worker.result(task, [ANSWER])]);
    expect(both.map(({ code }) => code).sort()).toEqual(["task.accepted", "task.already_accepted"]);
    expect((await worker.result(task, [ANSWER])).code).toBe("task.already_accepted");
    const events = await rowsOf(workspaceId, outboxEvents);
    expect(
      events
        .map((event) => ("type" in event ? String(event.type) : ""))
        .filter((type) => type.startsWith("task."))
        .sort(),
    ).toEqual(["task.created", "task.finished"]);
  });

  it("CR-185 keeps an answer whose page Zorli cannot read, marked as not checked", async () => {
    const { person } = await team();
    const { id } = await addTask(person);
    publish("https://closed.example.com/", 403);
    const worker = new Worker(person);
    const source = { source_url: "https://closed.example.com/", quote: "a team of 12" };
    expect((await worker.result(await worker.take(), [{ ...ANSWER, ...source }])).code).toBe(
      "task.accepted",
    );
    expect((await readTask(person, id)).answers["answer"]?.checked).toBe(false);
  });

  it("CR-185 asks nothing of an address inside a private network", async () => {
    const { person } = await team();
    await addTask(person, { fields: [field("site", { kind: "link" })] });
    const worker = new Worker(person);
    const task = await worker.take();
    for (const value of ["https://127.0.0.1/", "https://router.local/", "https://localhost/"])
      expect((await worker.result(task, [{ name: "site", value }], { finish: false })).ok).toBe(
        false,
      );
    expect(asked).toEqual([]);
  });

  it("CR-185 gives up a field after three tries: optional as not found, required to a person", async () => {
    const { person } = await team();
    const form = [field("city"), field("size", { kind: "number", required: false })];
    const wrong = [
      { name: "city", value: "Lyon" },
      { name: "size", value: "many" },
    ];
    const first = await addTask(person, { fields: form });
    const worker = new Worker(person);
    const task = await worker.take();
    await worker.result(task, wrong);
    await worker.result(task, wrong);
    expect((await worker.result(task, wrong)).code).toBe("task.accepted");
    expect((await readTask(person, first.id)).answers["size"]?.value).toBeNull();

    const second = await addTask(person, { fields: [field("size", { kind: "number" })] });
    const other = await worker.take();
    await worker.result(other, wrong.slice(1));
    await worker.result(other, wrong.slice(1));
    const last = await worker.result(other, wrong.slice(1));
    expect(last).toMatchObject({ ok: false, code: "task.attempts_used", next_step: "take_next" });
    expect(await readTask(person, second.id)).toMatchObject({
      status: "blocked",
      blockedReason: "attempts_used",
      group: "needs_you",
    });
  });
});

describe("a person's decision", () => {
  async function waiting() {
    const { workspaceId, person } = await team();
    publish(LINK, "<p>Demo</p>");
    const { id } = await addTask(person, { type: "make_something" });
    const worker = new Worker(person);
    const outcome = await worker.result(await worker.take(), MADE);
    expect(outcome).toMatchObject({ ok: true, code: "task.waiting_for_approval" });
    return { workspaceId, person, id, worker };
  }

  it("CR-185 approves a result, and only from the version the person saw", async () => {
    const { person, id } = await waiting();
    const { version } = await readTask(person, id);
    const path = `/v1/tasks/${id}/decision`;
    const stale = { action: "approve", version: version - 1 };
    expect((await refusedWith(send("POST", path, person, stale), 409)).code).toBe("task.changed");
    const approved = await answerOf(send("POST", path, person, { action: "approve", version }));
    expect(approved).toMatchObject({ status: "done", group: "done" });
    const twice = { action: "approve", version: version + 1 };
    expect((await refusedWith(send("POST", path, person, twice), 409)).code).toBe(
      "task.wrong_state",
    );
  });

  it("CR-185 lets only one of two decisions at once count", async () => {
    const { workspaceId, person, id } = await waiting();
    const { version } = await readTask(person, id);
    const path = `/v1/tasks/${id}/decision`;
    const answers = await Promise.all([
      send("POST", path, person, { action: "approve", version }),
      send("POST", path, person, { action: "reject", version, note: "Not our style." }),
    ]);
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await rowsOf(workspaceId, taskHistory)).toHaveLength(4);
  });

  it("CR-185 sends a result back with a note, and the next agent sees both", async () => {
    const { person, id, worker } = await waiting();
    const { version } = await readTask(person, id);
    const bare = { action: "ask_changes", version };
    expect(
      (await refusedWith(send("POST", `/v1/tasks/${id}/decision`, person, bare), 422)).code,
    ).toBe("task.note_required");
    await decide(person, id, "ask_changes", "Use their logo.");
    const outcome = await worker.ask();
    expect(outcome).toMatchObject({
      task: { id, attempt: 2, tries_left: 3 },
      work: { person_asks: "Use their logo.", accepted: { link: { value: LINK } } },
    });
  });

  it("CR-185 rejects with a reason, reopens, and keeps the earlier result in the history", async () => {
    const { person, id } = await waiting();
    expect(await decide(person, id, "reject", "Wrong company.")).toMatchObject({
      status: "failed",
    });
    expect(await decide(person, id, "reopen", "Try once more.")).toMatchObject({ status: "open" });
    const { history } = await readTask(person, id);
    expect(history.map(({ kind }) => kind)).toEqual([
      "created",
      "taken",
      "submitted",
      "rejected",
      "reopened",
    ]);
    expect(history[2]?.answers?.["link"]?.value).toBe(LINK);
  });

  it("CR-185 cancels a task under an agent's hands, and tells the agent to drop it", async () => {
    const { person } = await team();
    const { id } = await addTask(person);
    const worker = new Worker(person);
    const task = await worker.take();
    await decide(person, id, "cancel");
    expect(await worker.result(task, [ANSWER])).toMatchObject({
      ok: false,
      code: "task.cancelled",
      next_step: "take_next",
    });
  });

  it("CR-185 lets a person take a task over and finish it with their own words", async () => {
    const { person } = await team();
    const { id } = await addTask(person);
    const worker = new Worker(person);
    const task = await worker.take();
    const mine = await decide(person, id, "do_it_myself");
    expect(mine).toMatchObject({ blockedReason: "person", userId: person.userId });
    expect((await worker.result(task, [ANSWER])).code).toBe("task.held_by_another");
    const path = `/v1/tasks/${id}/finish`;
    const empty = { version: mine.version, fields: [] };
    const refused = await refusedWith(send("POST", path, person, empty), 422);
    expect(refused.details["issues"]).toEqual(["answer: Answer: this field is required"]);
    const done = { version: mine.version, fields: [{ name: "answer", value: "I know them: 12." }] };
    expect(await answerOf(send("POST", path, person, done))).toMatchObject({ status: "done" });
  });

  it("CR-185 always asks a person when a prospect will see the result", async () => {
    const { person } = await team();
    await addTask(person, { forProspect: true });
    const worker = new Worker(person);
    expect((await worker.result(await worker.take(), [ANSWER])).code).toBe(
      "task.waiting_for_approval",
    );
  });
});
