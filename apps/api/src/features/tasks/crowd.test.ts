// CR-185: many agents and people at once on one list, with everything that
// goes wrong in real work. Whatever the order of events, no task is done
// twice, none is lost, and nothing a prospect sees skips a person.
import {
  isNotNull,
  outboxEvents,
  taskAgents,
  taskHistory,
  taskLinks,
  taskPauses,
  tasks,
} from "@ce/db";
import { TASK_HELD_PER_WORKSPACE_MAX, TASK_SMALL_HELD_PER_AGENT_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import { isUnfinished, type TaskOutcomeCode, type TaskStatus } from "@ce/core/tasks";
import { MS_PER_MINUTE } from "@ce/core/time";
import { describe, expect, it } from "vitest";
import { chances, CrowdAgent, Ledger } from "./fixtures/crowd.ts";
import {
  addTask,
  ANSWER,
  clock,
  db,
  member,
  minute,
  PAGE,
  privateThread,
  send,
  team,
  useTasksApi,
  type As,
  type TaskView,
} from "./fixtures/tasks-api.ts";

useTasksApi();

const AGENTS = 50;
const TASKS = 300;
const SEED = 185;
/** After this many rounds nothing goes wrong any more, so the list must empty. */
const STORMY_ROUNDS = 25;
const ROUNDS_MAX = 160;
const ROUND = 5 * MS_PER_MINUTE;
const TIMEOUT = 180_000;

type Task = typeof tasks.$inferSelect;
type Line = typeof taskHistory.$inferSelect;

const repositoryOf = (workspaceId: Id<"ws">) => db().forWorkspace(workspaceId);

/** Answers a crowd like this one must have met, so that a quiet run does not pass for a hard one. */
const MET: readonly TaskOutcomeCode[] = [
  "task.accepted",
  "task.waiting_for_approval",
  "task.already_accepted",
  "task.given_back",
  "task.held",
  "task.held_by_another",
  "task.cancelled",
  "task.result_needs_fixing",
  "task.saved",
];

/** A list as a workspace has it: lookups, things for prospects, paid work, private mail, special tools. */
async function fill(person: As, threadId: string): Promise<void> {
  const kinds: Record<string, unknown>[] = [
    {},
    {},
    { priority: "urgent" },
    { forProspect: true },
    { type: "make_something" },
    { threadId },
    { tools: ["figma"] },
  ];
  const fails = ["ask_person", "go_on", "cancel"];
  let before: TaskView[] = [];
  for (let from = 0; from < TASKS; from += AGENTS)
    // One in five waits for a task of the round before, up to four in a row.
    before = await Promise.all(
      Array.from({ length: AGENTS }, (_, at) => {
        const awaited = at % 5 === 0 && (from / AGENTS) % 4 > 0 ? before[at] : undefined;
        const waitsFor = awaited && { taskIds: [awaited.id], ifItFails: fails[at % fails.length] };
        return addTask(person, { ...kinds[(from + at) % kinds.length], waitsFor });
      }),
    );
}

function grouped<Row, Key>(rows: readonly Row[], keyOf: (row: Row) => Key): Map<Key, Row[]> {
  const groups = new Map<Key, Row[]>();
  for (const row of rows) groups.set(keyOf(row), [...(groups.get(keyOf(row)) ?? []), row]);
  return groups;
}

/** What the people do in one round with some of the tasks that wait for them. */
async function decideSome(person: As, all: readonly Task[], chance: () => number): Promise<void> {
  const act = async (task: Task) => {
    const { id, version } = task;
    const luck = chance();
    const decision = (action: string, note?: string) =>
      send("POST", `/v1/tasks/${id}/decision`, person, { action, version, note });
    const fields =
      task.fields === null && task.paid
        ? [
            { name: "link", value: PAGE },
            { name: "title", value: "Made by hand" },
          ]
        : [ANSWER];
    const response = await (task.status === "review"
      ? luck < 0.8
        ? decision("approve")
        : luck < 0.95
          ? decision("ask_changes", "Say it in fewer words.")
          : decision("reject", "Not what was asked.")
      : task.status === "taken"
        ? decision(luck < 0.5 ? "take_back" : "cancel")
        : luck < 0.8
          ? decision("try_again", "It is on the about page.")
          : send("POST", `/v1/tasks/${id}/finish`, person, { version, fields }));
    // An agent or the every-minute job may have come first: then the person is told so.
    expect([200, 409], await response.clone().text()).toContain(response.status);
  };
  const waiting = all.filter(({ needsPerson }) => needsPerson);
  const interrupted = all.filter(({ status }) => status === "taken" && chance() < 0.02);
  await Promise.all([...waiting, ...interrupted].map(act));
}

/** A person looks at what was paused and lets it go on. */
async function resumeAll(person: As, workspaceId: Id<"ws">): Promise<void> {
  const repository = db().forWorkspace(workspaceId);
  const agents = await repository.select(taskAgents, { where: isNotNull(taskAgents.pausedAt) });
  const pauses = await repository.select(taskPauses);
  const resumed = [
    ...agents.map(({ id }) => ({ scope: "agent", id })),
    ...pauses.map(({ scope }) => ({ scope: "type", id: scope })),
  ];
  for (const pause of resumed) {
    const response = await send("POST", "/v1/task-agents/pause", person, {
      ...pause,
      paused: false,
    });
    expect(response.status).toBe(200);
  }
}

/** Nobody holds more than they may: one task, or a few small ones. */
function expectFairHolds(all: readonly Task[]): void {
  const taken = all.filter(({ status }) => status === "taken");
  expect(taken.length).toBeLessThanOrEqual(TASK_HELD_PER_WORKSPACE_MAX);
  const holders = grouped(taken, ({ agentId }) => agentId);
  expect(holders.has(null)).toBe(false);
  for (const held of holders.values()) {
    const now = held.filter(({ wakeAt }) => (wakeAt ?? 0) > clock.now());
    expect(now.length).toBeLessThanOrEqual(
      now.every(({ small }) => small) ? TASK_SMALL_HELD_PER_AGENT_MAX : 1,
    );
  }
}

/** One task's whole story, from its history lines alone. */
function expectOneStory(task: Task, lines: readonly Line[], ledger: Ledger, waited: boolean): void {
  const story = lines.toSorted((a, b) => a.version - b.version);
  const label = `${task.id}: ${story.map(({ kind }) => kind).join(", ")}`;
  expect(
    story.map(({ version }) => version),
    label,
  ).toEqual(Array.from({ length: task.version }, (_, at) => at + 1));
  const takes = story.filter(({ kind }) => kind === "taken");
  expect(
    takes.map(({ attempt }) => attempt),
    label,
  ).toEqual(Array.from({ length: task.attempt }, (_, at) => at + 1));
  // A task that waits is given out once what it waits for is over, or a person said to go on.
  const beforeTaken = story.slice(
    0,
    story.findIndex(({ kind }) => kind === "taken"),
  );
  if (waited && takes.length > 0)
    expect(
      beforeTaken.some(({ kind }) => kind === "ready" || kind === "reopened"),
      label,
    ).toBe(true);
  const holder = new Map(takes.map(({ attempt, agentId }) => [attempt, agentId]));
  for (const [attempt, agentId] of holder)
    expect(ledger.given.get(`${task.id}:${String(attempt)}`), label).toBe(agentId);
  // A result counts only from the agent that had the task at that attempt.
  const results = story.filter(
    ({ kind, agentId }) => agentId !== null && (kind === "submitted" || kind === "finished"),
  );
  for (const { attempt, agentId } of results) expect(holder.get(attempt), label).toBe(agentId);
  expect(new Set(results.map(({ attempt }) => attempt)).size, label).toBe(results.length);
  expect(ledger.accepted.get(task.id) ?? 0, label).toBe(results.length);
  if (task.status === "done" && task.needsApproval)
    expect(story.at(-1)?.userId, `no person saw ${label}`).not.toBeNull();
}

/** Each end is told once, whatever was tried and sent twice on the way. */
async function expectEvents(workspaceId: Id<"ws">, all: readonly Task[]): Promise<void> {
  const events = await repositoryOf(workspaceId).select(outboxEvents);
  const told = (type: string) => events.filter((event) => event.type === type).length;
  const ended = (status: TaskStatus) => all.filter((task) => task.status === status).length;
  expect({
    created: told("task.created"),
    finished: told("task.finished"),
    failed: told("task.failed"),
    cancelled: told("task.cancelled"),
  }).toEqual({
    created: TASKS,
    finished: ended("done"),
    failed: ended("failed"),
    cancelled: ended("cancelled"),
  });
}

describe("many agents at once", () => {
  it(
    `CR-185 ${String(AGENTS)} agents finish ${String(TASKS)} tasks through lost answers, silence, failures and people's decisions, each once`,
    async () => {
      const { workspaceId, person } = await team();
      const colleague: As = { ...member(workspaceId), deny: "ownership.manage" };
      const threadId = await privateThread(workspaceId, person.userId);
      await fill(person, threadId);
      const ledger = new Ledger();
      const agents = Array.from({ length: AGENTS }, (_, at) => {
        const tools = at % 2 === 0 ? ["figma"] : [];
        return new CrowdAgent(at % 5 === 0 ? colleague : person, tools, ledger, chances(SEED + at));
      });
      const chance = chances(SEED - 1);

      let left = TASKS;
      let round = 0;
      for (; left > 0 && round < ROUNDS_MAX; round += 1) {
        const calm = round >= STORMY_ROUNDS;
        const before = await repositoryOf(workspaceId).select(tasks);
        await Promise.all([
          ...agents.map((agent) => agent.act(round, calm)),
          decideSome(person, before, chance),
          minute(),
        ]);
        await resumeAll(person, workspaceId);
        const now = await repositoryOf(workspaceId).select(tasks);
        expectFairHolds(now);
        left = now.filter(({ status }) => isUnfinished(status)).length;
        clock.advance(ROUND);
      }

      const seen = `after ${String(round)} rounds: ${JSON.stringify([...ledger.codes])}`;
      expect(left, seen).toBe(0);
      expect(ledger.wrong).toEqual([]);
      const repository = repositoryOf(workspaceId);
      const all = await repository.select(tasks);
      const lines = grouped(await repository.select(taskHistory), ({ taskId }) => taskId);
      expect(all).toHaveLength(TASKS);
      const waited = new Set((await repository.select(taskLinks)).map(({ taskId }) => taskId));
      expect(waited.size).toBeGreaterThan(0);
      for (const task of all)
        expectOneStory(task, lines.get(task.id) ?? [], ledger, waited.has(task.id));
      await expectEvents(workspaceId, all);
      // The storm really blew: what a real crowd meets was met here.
      for (const code of MET)
        expect(ledger.codes.get(code) ?? 0, `${code} ${seen}`).toBeGreaterThan(0);
      const mine = new Set(all.filter((task) => task.threadId !== null).map(({ id }) => id));
      const outsiders = new Set(
        agents.filter((agent) => agent.person === colleague).map((agent) => agent.id),
      );
      const leaked = [...ledger.given].filter(
        ([key, agent]) => mine.has(key.split(":")[0] ?? "") && outsiders.has(agent),
      );
      expect(leaked).toEqual([]);
    },
    TIMEOUT,
  );
});
