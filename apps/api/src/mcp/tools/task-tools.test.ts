// CR-185: tasks over MCP. An agent takes a task, sends its result and is told
// the next step in every answer; a refusal it can act on is an answer marked
// as an error; judging results and resuming paused work stay a person's; and
// the do-tasks skill names only real tools, actions and steps. Against the
// fake BuildBase; fake values only.
import { TASK_AGENT_RATE_LIMIT_PERIOD_SECONDS } from "@ce/core/constants";
import { NEXT_STEPS } from "@ce/core/tasks";
import { describe, expect, it } from "vitest";
import { useWebhooksApi } from "../../http/routes/webhooks/buildbase/fixtures/webhooks-api.ts";
import { callTool } from "../fixtures/mcp.ts";
import { answered, APP, outreachTeam, refusal } from "../fixtures/outreach.ts";
import { listed, load } from "../fixtures/skills.ts";
import { loosensApproval } from "./decisions-tasks.ts";
import { agentToolsOf, AGENT_DECISIONS } from "./index.ts";

const api = useWebhooksApi();

interface Outcome {
  ok: boolean;
  code: string;
  next_step: string;
  message: string;
  task: { id: string; attempt: number };
  agent: { id: string };
  work: { title: string; fields: { name: string }[] };
  fields: { name: string; code: string; expected: string }[];
  retry_after_seconds: number;
  app_url: string;
}

const FIELDS = [
  { name: "link", label: "Link", kind: "text", required: true, source: false },
  { name: "size", label: "Size", kind: "number", required: true, source: false },
];
let asks = 0;

async function doTasks(token: string, args: Record<string, unknown>) {
  const result = await callTool(api, token, "do_tasks", args);
  return { result, outcome: result.structuredContent as unknown as Outcome };
}

const next = (token: string, args: Record<string, unknown> = {}) =>
  doTasks(token, { action: "next", request_id: `ask-${String((asks += 1))}`, ...args });

async function addTask(token: string, over: Record<string, unknown> = {}): Promise<string> {
  const body = {
    type: "look_something_up",
    title: `Task ${crypto.randomUUID()}`,
    fields: FIELDS,
    ...over,
  };
  const { task } = await answered(api, token, "manage_tasks", { action: "add", body });
  return (task as { id: string }).id;
}

describe("do_tasks", () => {
  it("CR-185 takes a task, saves a part, corrects a field, finishes and asks for more, by the answers alone", async () => {
    const t = await outreachTeam(api);
    const id = await addTask(t.memberToken);
    const first = await next(t.memberToken, { name: "Research" });
    expect(first.result.isError).not.toBe(true);
    expect(first.outcome).toMatchObject({ ok: true, code: "task.taken", next_step: "continue" });
    expect(first.outcome.task.id).toBe(id);
    expect(first.outcome.work.fields.map(({ name }) => name)).toEqual(["link", "size"]);
    const mine = {
      agent: first.outcome.agent.id,
      task_id: id,
      attempt: first.outcome.task.attempt,
    };

    const link = { name: "link", value: "https://files.example.com/a" };
    const part = await doTasks(t.memberToken, {
      action: "result",
      ...mine,
      fields: [link],
      finish: false,
    });
    expect(part.outcome).toMatchObject({ code: "task.saved", next_step: "continue" });
    expect((await doTasks(t.memberToken, { action: "hold", ...mine })).outcome.code).toBe(
      "task.held",
    );

    const wrong = await doTasks(t.memberToken, {
      action: "result",
      ...mine,
      fields: [{ name: "size", value: "big" }],
    });
    expect(wrong.result.isError).toBe(true);
    expect(wrong.outcome).toMatchObject({
      ok: false,
      code: "task.result_needs_fixing",
      next_step: "fix_and_resend",
      fields: [{ name: "size" }],
    });

    const done = await doTasks(t.memberToken, {
      action: "result",
      ...mine,
      fields: [{ name: "size", value: 12 }],
    });
    expect(done.outcome).toMatchObject({ code: "task.accepted", next_step: "take_next" });
    expect(done.outcome.app_url).toBe(`${APP}/tasks?task=${id}`);
    const last = await next(t.memberToken, { agent: mine.agent });
    expect(last.outcome).toMatchObject({
      ok: true,
      code: "task.none_ready",
      // Another task may still follow from the one just finished.
      next_step: "wait_and_retry",
    });
  });

  it("CR-185 a second agent gets another task, and goes on from one that was given back", async () => {
    const t = await outreachTeam(api);
    const [a, b] = [await addTask(t.memberToken), await addTask(t.memberToken)];
    const one = (await next(t.memberToken)).outcome;
    const two = (await next(t.memberToken)).outcome;
    expect([one.task.id, two.task.id].sort()).toEqual([a, b].sort());
    expect(one.agent.id).not.toBe(two.agent.id);
    // The other agent's task is not this one's to finish.
    const taken = await doTasks(t.memberToken, {
      action: "result",
      agent: two.agent.id,
      task_id: one.task.id,
      attempt: one.task.attempt,
      fields: [],
    });
    expect(taken.outcome).toMatchObject({ code: "task.held_by_another", next_step: "take_next" });

    const back = await doTasks(t.memberToken, {
      action: "give_back",
      agent: one.agent.id,
      task_id: one.task.id,
      attempt: one.task.attempt,
      reason: "cannot_do",
      note: "The site needs a sign-in I do not have.",
    });
    expect(back.outcome.code).toBe("task.given_back");
    const third = (await next(t.memberToken)).outcome;
    expect(third.task.id).toBe(one.task.id);
    expect(third.work).toMatchObject({ earlier_note: "The site needs a sign-in I do not have." });
  });

  it("CR-185 a call that lacks something names all of it, and changes nothing", async () => {
    const t = await outreachTeam(api);
    const lacking = await callTool(api, t.memberToken, "do_tasks", {
      action: "result",
      fields: [],
    });
    expect(JSON.stringify(lacking.structuredContent)).toMatch(/agent .+task_id .+attempt /);
    expect(refusal(lacking)).toMatchObject({
      code: "bad_request",
      details: { code: "mcp.field_required", fields: ["agent", "task_id", "attempt"] },
    });
    const noAsk = await callTool(api, t.memberToken, "do_tasks", { action: "next" });
    expect(refusal(noAsk).details).toMatchObject({ field: "request_id" });
  });

  it("CR-185 one agent that calls too often is slowed down, with the time to wait", async () => {
    const t = await outreachTeam(api);
    await addTask(t.memberToken);
    const keys: string[] = [];
    const limiter: RateLimit = {
      limit: ({ key }) => {
        keys.push(key);
        return Promise.resolve({ success: false });
      },
    };
    const bindings = api.workerEnv as { TASK_AGENT_RATE_LIMITER?: RateLimit };
    bindings.TASK_AGENT_RATE_LIMITER = limiter;
    try {
      const { result, outcome } = await next(t.memberToken);
      expect(result.isError).toBe(true);
      expect(outcome).toMatchObject({
        code: "assistant.slow_down",
        next_step: "wait_and_retry",
        retry_after_seconds: TASK_AGENT_RATE_LIMIT_PERIOD_SECONDS,
      });
    } finally {
      delete bindings.TASK_AGENT_RATE_LIMITER;
    }
    expect(keys).toEqual([expect.stringMatching(/^agent:wrk_/)]);
  });
});

describe("manage_tasks", () => {
  const manage = (token: string, args: Record<string, unknown>) =>
    answered(api, token, "manage_tasks", args);

  it("CR-185 lists, reads, counts and edits tasks, and shows types and agents", async () => {
    const t = await outreachTeam(api);
    const id = await addTask(t.memberToken);
    expect(await manage(t.memberToken, { action: "count" })).toMatchObject({ waiting: 1 });
    const list = await manage(t.memberToken, { action: "list", group: "waiting" });
    expect(JSON.stringify(list["items"])).toContain(id);
    const task = await manage(t.memberToken, { action: "get", taskId: id });
    const edited = await manage(t.memberToken, {
      action: "edit",
      taskId: id,
      body: { version: task["version"], priority: "top" },
    });
    expect(edited).toMatchObject({ priority: "top", app_url: `${APP}/tasks?task=${id}` });
    const types = await manage(t.memberToken, { action: "types" });
    expect(JSON.stringify(types)).toContain("look_something_up");
    expect(await manage(t.memberToken, { action: "agents" })).toMatchObject({ items: [] });
  });

  it("CR-185 an agent may pause the work, never resume it, judge a result or loosen approval", async () => {
    const t = await outreachTeam(api);
    await addTask(t.memberToken);
    const pause = (paused: boolean) =>
      manage(t.ownerToken, { action: "pause", body: { scope: "workspace", paused } });
    await pause(true);
    expect((await next(t.memberToken)).outcome).toMatchObject({
      code: "assistant.paused",
      next_step: "stop",
    });
    expect(await pause(false)).toMatchObject({ changed: false, app_url: `${APP}/tasks` });
    expect((await next(t.memberToken)).outcome.code).toBe("assistant.paused");

    const { items } = (await manage(t.memberToken, { action: "types" })) as {
      items: { id: string; version: number }[];
    };
    const change = await manage(t.memberToken, {
      action: "change_type",
      typeId: items[0]?.id,
      body: { version: items[0]?.version, approval: "never" },
    });
    expect(change).toMatchObject({ changed: false });
    // CR-224: a new type may not skip the person either.
    expect(AGENT_DECISIONS["createTaskType"]).toMatchObject({ needsPerson: loosensApproval });
    expect(loosensApproval({ body: { approval: "always" } })).toBeUndefined();
    for (const route of ["decideTask", "finishTask", "limitTaskAgent"])
      expect(AGENT_DECISIONS[route]?.access, route).toBe("link");
  });
});

describe("results as different AI apps send them", () => {
  it("CR-189 takes a table as JSON text and as a single row, and an empty optional field", async () => {
    const t = await outreachTeam(api);
    const table = { name: "clients", label: "Clients", kind: "table", source: false };
    const fields = [
      { ...table, required: true, options: ["name", "since"] },
      { name: "other", label: "Other", kind: "text", required: false, source: false },
    ];
    const row = { name: "Harbour Bakery", since: 2019 };
    for (const value of [JSON.stringify([row]), row]) {
      await addTask(t.memberToken, { fields });
      const { outcome } = await next(t.memberToken);
      const sent = await doTasks(t.memberToken, {
        action: "result",
        ...{ agent: outcome.agent.id, task_id: outcome.task.id, attempt: outcome.task.attempt },
        fields: [
          { name: "clients", value },
          { name: "other", value: "" },
        ],
      });
      expect(sent.outcome.ok, JSON.stringify(sent.outcome)).toBe(true);
    }
  });
});

describe("the do-tasks skill", () => {
  it("CR-185 names only tools and actions that exist, and every next step", async () => {
    const t = await outreachTeam(api);
    const entry = (await listed(api, t.memberToken)).find(
      ({ frontmatter }) => frontmatter.name === "do-tasks",
    );
    if (entry === undefined) throw new Error("no skill");
    const text = (await load(api, t.memberToken, entry))["SKILL.md"] ?? "";
    for (const step of Object.keys(NEXT_STEPS)) expect(text, step).toContain(`\`${step}\``);
    const tools = agentToolsOf(api.app);
    const work = tools.find(({ name }) => name === "do_tasks");
    const input = JSON.stringify(work?.inputSchema ?? {});
    const known = new Set([
      ...tools.map(({ name }) => name),
      ...Object.keys(NEXT_STEPS),
      // Fields of the answer.
      "next_step",
      "person_asks",
    ]);
    const named = [...text.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map(([, name = ""]) => name);
    expect(named.length).toBeGreaterThan(0);
    expect(named.filter((name) => !known.has(name) && !input.includes(name))).toEqual([]);
  });
});
