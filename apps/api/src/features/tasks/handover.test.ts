// CR-185: tasks that stop halfway. Each reason has its own way back, and the
// next agent goes on from what the last one saved.
import { taskAgents } from "@ce/db";
import { describe, expect, it } from "vitest";
import { MS_PER_MINUTE } from "@ce/core/time";
import {
  addTask,
  ANSWER,
  answerOf,
  clock,
  decide,
  field,
  minute,
  publish,
  readTask,
  rowsOf,
  send,
  team,
  useTasksApi,
  Worker,
  type AgentsView,
  type As,
} from "./fixtures/tasks-api.ts";

useTasksApi();

const kinds = async (person: As, id: string) =>
  (await readTask(person, id)).history.map(({ kind }) => kind);

describe("handing a task over", () => {
  it("CR-185 opens a silent agent's task again, and refuses its late result once taken", async () => {
    const { person } = await team();
    const { id } = await addTask(person);
    const silent = new Worker(person);
    const old = await silent.take();
    clock.advance(31 * MS_PER_MINUTE);
    const next = new Worker(person);
    const taken = await next.take();
    expect(taken).toEqual({ id, attempt: 2 });
    expect(await silent.result(old, [ANSWER])).toMatchObject({
      ok: false,
      code: "task.held_by_another",
      next_step: "take_next",
    });
    expect((await next.result(taken, [ANSWER])).code).toBe("task.accepted");
    expect(await kinds(person, id)).toEqual([
      "created",
      "taken",
      "hold_ended",
      "taken",
      "finished",
    ]);
  });

  it("CR-185 still takes a late result while nobody else has the task", async () => {
    const { person } = await team();
    await addTask(person);
    const slow = new Worker(person);
    const task = await slow.take();
    clock.advance(31 * MS_PER_MINUTE);
    expect(await minute()).toBeGreaterThan(0);
    expect((await slow.result(task, [ANSWER])).code).toBe("task.accepted");
  });

  it("CR-185 keeps a task for an agent that shows it is there", async () => {
    const { person } = await team();
    const { id } = await addTask(person);
    const worker = new Worker(person);
    const task = await worker.take();
    for (let each = 0; each < 3; each += 1) {
      clock.advance(20 * MS_PER_MINUTE);
      expect((await worker.hold(task)).code).toBe("task.held");
    }
    await minute();
    expect(await kinds(person, id)).toEqual(["created", "taken"]);
    clock.advance(31 * MS_PER_MINUTE);
    await minute();
    expect((await worker.hold(task)).code).toBe("task.held");
    expect(await kinds(person, id)).toEqual(["created", "taken", "hold_ended", "resumed"]);
  });

  it("CR-185 gives the next agent the saved fields and the last one's note, as a note", async () => {
    const { person } = await team();
    await addTask(person, { fields: [field("city"), field("size")] });
    const first = new Worker(person);
    const task = await first.take();
    const saved = await first.result(task, [{ name: "city", value: "Lyon" }], {
      finish: false,
      note: "The size is not on the home page.",
    });
    expect(saved).toMatchObject({ ok: true, code: "task.saved", task: { status: "taken" } });
    await first.giveBack(task, "cannot_do", { note: "I ran out of time." });
    // Not offered again to the agent that gave it up.
    expect((await first.ask()).code).toBe("task.none_ready");
    const second = new Worker(person);
    const outcome = await second.ask();
    expect(outcome.work).toMatchObject({
      accepted: { city: { value: "Lyon" } },
      earlier_note: "I ran out of time.",
      person_asks: null,
    });
    const taken = { id: outcome.task?.id ?? "", attempt: outcome.task?.attempt ?? 0 };
    expect((await second.result(taken, [{ name: "size", value: "12" }])).code).toBe(
      "task.accepted",
    );
  });

  it("CR-185 sends a task to a person after three failed attempts, and tries again clean", async () => {
    const { person } = await team();
    const { id } = await addTask(person);
    for (let each = 0; each < 3; each += 1) {
      const worker = new Worker(person);
      await worker.giveBack(await worker.take(), "cannot_do");
      // Another task is done in between, so the type itself is not at fault.
      const other = await addTask(person, { priority: "urgent" });
      const good = new Worker(person);
      expect((await good.result(await good.take(), [ANSWER])).task?.id).toBe(other.id);
    }
    expect(await readTask(person, id)).toMatchObject({
      status: "blocked",
      blockedReason: "attempts_used",
      group: "needs_you",
      failures: 3,
    });
    const again = await decide(person, id, "try_again", "Look at the jobs page.");
    expect(again).toMatchObject({ status: "open", failures: 0 });
    expect((await new Worker(person).ask()).work?.person_asks).toBe("Look at the jobs page.");
  });

  it("CR-185 passes a task on to an agent with the tool that was missing, uncounted", async () => {
    const { person } = await team();
    const { id } = await addTask(person);
    const without = new Worker(person, ["figma", "canva"]);
    await without.giveBack(await without.take(), "tool_missing", { tool: "Figma" });
    expect(await readTask(person, id)).toMatchObject({
      status: "open",
      failures: 0,
      tools: ["figma"],
    });
    without.tools.shift();
    expect((await without.ask()).code).toBe("task.none_ready");
    expect((await new Worker(person, ["figma"]).take()).id).toBe(id);
  });

  it("CR-185 tries a site that is down after 15 minutes, 1 hour and 4 hours, then asks a person", async () => {
    const { person } = await team();
    const { id } = await addTask(person);
    const worker = new Worker(person);
    for (const wait of [15, 60, 240]) {
      await worker.giveBack(await worker.take(), "service_down");
      expect(await readTask(person, id)).toMatchObject({
        status: "blocked",
        group: "waiting",
        failures: 0,
        retryAt: clock.now() + wait * MS_PER_MINUTE,
      });
      clock.advance((wait - 1) * MS_PER_MINUTE);
      const early = await worker.ask({ can_wait: true });
      expect(early).toMatchObject({ code: "task.none_ready" });
      expect(early.retry_after_seconds).toBeGreaterThanOrEqual(60);
      clock.advance(MS_PER_MINUTE);
    }
    await worker.giveBack(await worker.take(), "service_down");
    expect(await readTask(person, id)).toMatchObject({ group: "needs_you", retryAt: null });
  });

  it("CR-185 asks a person for missing information and gives the answer to the next agent", async () => {
    const { person } = await team();
    const { id } = await addTask(person);
    const worker = new Worker(person);
    await worker.giveBack(await worker.take(), "info_missing", { note: "Which office?" });
    expect(await readTask(person, id)).toMatchObject({
      group: "needs_you",
      blockedReason: "info_missing",
      agentNote: "Which office?",
    });
    await decide(person, id, "try_again", "The one in Lyon.");
    // The agent that asked may go on with it.
    expect((await worker.ask()).work?.person_asks).toBe("The one in Lyon.");
  });

  it("CR-185 sends paid work with nothing saved to a person, and goes on from a saved link", async () => {
    const { person } = await team();
    publish("https://demo.example.com/1", "<p>Demo</p>");
    const link = { name: "link", value: "https://demo.example.com/1" };
    const { id } = await addTask(person, { type: "make_something" });
    const silent = new Worker(person);
    const task = await silent.take();
    clock.advance(121 * MS_PER_MINUTE);
    await minute();
    expect(await readTask(person, id)).toMatchObject({
      blockedReason: "paid_unfinished",
      group: "needs_you",
    });
    // It comes back after all, with the link it made: nothing is paid for twice.
    expect((await silent.result(task, [link], { finish: false })).code).toBe("task.saved");
    clock.advance(121 * MS_PER_MINUTE);
    await minute();
    const outcome = await new Worker(person).ask();
    expect(outcome.work?.accepted["link"]).toMatchObject({ value: link.value, checked: true });
  });

  it("CR-185 pauses an agent after five failures in a row, and a type when several agents fail", async () => {
    const { workspaceId, person } = await team();
    const good = new Worker(person);
    const bad = new Worker(person);
    for (let each = 0; each < 5; each += 1) {
      await addTask(person);
      await bad.giveBack(await bad.take(), "cannot_do");
      await good.result(await good.take(), [ANSWER]);
    }
    expect((await bad.ask()).code).toBe("assistant.paused");
    const { items } = await answerOf<AgentsView>(send("GET", "/v1/task-agents", person));
    expect(items.find(({ id }) => id === bad.id)).toMatchObject({
      state: "paused",
      pausedBy: null,
    });
    expect(items.find(({ id }) => id === good.id)).toMatchObject({ state: "idle", doneToday: 5 });

    clock.advance(61 * MS_PER_MINUTE);
    for (let each = 0; each < 3; each += 1) {
      const worker = new Worker(person);
      await addTask(person, { priority: "urgent" });
      await worker.giveBack(await worker.take(), "cannot_do");
    }
    const { pauses } = await answerOf<AgentsView>(send("GET", "/v1/task-agents", person));
    expect(pauses.types).toHaveLength(1);
    const agents = await rowsOf(workspaceId, taskAgents);
    expect(agents).toHaveLength(5);
  });
});
