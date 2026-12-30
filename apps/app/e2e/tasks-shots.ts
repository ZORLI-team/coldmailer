/**
 * Tasks at work, and their screenshots (CR-185, D-024): tasks a person
 * added, and three agents that took, finished, asked about and gave back
 * some of them, all through the API as the signed-in person's agents call
 * it. Then the Tasks screen, one task open, the agents, and the task types
 * in Settings.
 */
import type { BrowserContext, Page } from "playwright";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;
export type Json = Record<string, unknown>;
export type Call = (method: "GET" | "POST" | "PUT", path: string, body?: Json) => Promise<Json>;

export const SIZE_TASK = "Find the team size of Copperleaf";
export const SAMPLE_TASK = "Make a welcome sample for Northwind Studio";
export const HELD_TASK = "Read the pricing page of Harbor Labs";

/** Calls the API as the person signed in to `context`, with the headers the app itself sends. */
export async function apiCaller(stack: Stack, context: BrowserContext): Promise<Call> {
  const page = await context.newPage();
  const asked = page.waitForRequest(
    (request) => request.url().endsWith("/v1/tasks/summary") && request.method() === "GET",
  );
  await page.goto(`${stack.appOrigin}/tasks`);
  const sent = await (await asked).allHeaders();
  await page.close();
  const kept = Object.entries(sent).filter(
    ([name]) => /^(authorization|cookie|origin)$/.test(name) || name.startsWith("x-"),
  );
  const headers = { ...Object.fromEntries(kept), "Content-Type": "application/json" };
  return async (method, path, body) => {
    const response = await fetch(`${stack.apiOrigin}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const answer = (await response.json()) as Json;
    if (!response.ok) throw new Error(`${method} ${path}: ${JSON.stringify(answer)}`);
    return answer;
  };
}

export interface Taken {
  readonly agent: string;
  readonly attempt: number;
  readonly taskId: string;
  readonly title: string;
}

/** One of an agent's own calls, which says in `ok` whether it did what was asked. */
export async function work(call: Call, path: string, body: Json): Promise<Json> {
  const answer = await call("POST", path, body);
  if (answer["ok"] !== true) throw new Error(`${path}: ${JSON.stringify(answer)}`);
  return answer;
}

/** An agent asks for its next task. */
export async function take(call: Call, name: string): Promise<Taken> {
  const answer = await work(call, "/v1/tasks/next", { request_id: crypto.randomUUID(), name });
  const { task, agent, work: brief } = answer as Record<string, Json | null>;
  if (!task) throw new Error(`no task: ${JSON.stringify(answer)}`);
  return {
    agent: String(agent?.["id"]),
    attempt: Number(task["attempt"]),
    taskId: String(task["id"]),
    title: String(brief?.["title"]),
  };
}

export const IMPROVE_TASK = 'Improve "Look something up"';

/**
 * Two answers a person turned down for the same reason, the first by a note
 * for every task of the type, and the change an agent suggests from them.
 * Answers the suggestion's task.
 */
export async function seedSuggestion(call: Call): Promise<string> {
  const cases: string[] = [];
  for (const title of ["Count the offices of Fernway", "Count the offices of Harbor Labs"]) {
    const { agent, attempt, taskId } = await (async () => {
      await call("POST", "/v1/tasks", {
        ...{ type: "look_something_up", title, priority: "top", forProspect: true },
      });
      return take(call, "Claude research");
    })();
    const fields = [
      {
        name: "answer",
        value: "Three offices",
        source_url: "https://fernway.example/about",
        quote: "our three offices",
      },
    ];
    await work(call, `/v1/tasks/${taskId}/result`, { agent, attempt, fields, finish: true });
    const { version } = await call("GET", `/v1/tasks/${taskId}`);
    const note = "Name the cities too.";
    await call("POST", `/v1/tasks/${taskId}/decision`, { action: "reject", version, note });
    cases.push(taskId);
  }
  const { items } = (await call("GET", "/v1/task-types")) as { items: Json[] };
  const type = items.find(({ key }) => key === "look_something_up");
  const improve = `/v1/task-types/${String(type?.["id"])}/improve`;
  const { task } = (await call("POST", improve)) as { task: Json };
  const { agent, attempt, taskId } = await take(call, "Claude research");
  if (taskId !== task["id"]) throw new Error("the agent got another task");
  const values = {
    change: true,
    why: "Both answers were turned down for the same reason: a number without the cities.",
    version: type?.["version"],
    cases,
    guide: `${String(type?.["guide"])}\nWhen you count places, name each city.`,
    field_changes: [{ field: "answer", setting: "max_words", value: 60 }],
  };
  const fields = Object.entries(values).map(([name, value]) => ({ name, value }));
  await work(call, `/v1/tasks/${taskId}/result`, { agent, attempt, fields, finish: true });
  return taskId;
}

/** Tasks in every group: to approve, asked about, being worked on, waiting and done. */
export async function seedTasks(call: Call): Promise<void> {
  const add = (type: string, title: string, more: Json = {}) =>
    call("POST", "/v1/tasks", { type, title, ...more });
  const send = async ({ taskId, agent, attempt }: Taken, fields: Json[], note?: string) =>
    work(call, `/v1/tasks/${taskId}/result`, { agent, attempt, fields, finish: true, note });

  await add("look_something_up", SIZE_TASK, {
    details: "How many people work there today? It goes in the first email.",
    priority: "top",
    forProspect: true,
  });
  await send(
    await take(call, "Claude research"),
    [
      {
        name: "answer",
        value: "42 people, most of them in Leeds.",
        source_url: "https://copperleaf.example/about",
        quote: "We are a team of 42",
      },
    ],
    "Their own page says 42; an older press page says 30.",
  );
  await add("make_something", SAMPLE_TASK, {
    details: "A one-page welcome pack with their logo.",
    priority: "top",
  });
  const asked = await take(call, "ChatGPT samples");
  await work(call, `/v1/tasks/${asked.taskId}/give-back`, {
    agent: asked.agent,
    attempt: asked.attempt,
    reason: "info_missing",
    note: "Which of the two templates should I use, the blue or the plain one?",
  });
  await add("look_something_up", HELD_TASK, { priority: "top" });
  await take(call, "Cursor");
  await add("look_something_up", "Find who runs finance at Bright & Co", { priority: "urgent" });
  const { task } = (await add("look_something_up", "Check whether Fernway is still hiring", {
    priority: "low",
  })) as { task: Json };
  await add("look_something_up", "Compare Fernway with their two rivals", {
    waitsFor: { taskIds: [task["id"]] },
  });
}

export async function openTasks(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/tasks`);
  await page.getByRole("list", { name: "Tasks", exact: true }).waitFor();
}

export async function openSizeTask(stack: Stack, page: Page): Promise<void> {
  await openTasks(stack, page);
  await page.getByRole("link", { name: new RegExp(SIZE_TASK) }).click();
  const sheet = page.getByRole("dialog", { name: SIZE_TASK });
  await sheet.getByRole("button", { name: /^Approve( and open next)?$/ }).waitFor();
}

export async function openSuggestion(stack: Stack, page: Page, taskId: string): Promise<void> {
  await page.goto(`${stack.appOrigin}/tasks?task=${taskId}`);
  const sheet = page.getByRole("dialog", { name: IMPROVE_TASK });
  await sheet.getByRole("region", { name: "Tasks that show it" }).waitFor();
}

export async function openAgents(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/tasks?tab=agents`);
  await page.getByRole("list", { name: "Agents" }).waitFor();
}

export async function openTypes(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/settings/task-types`);
  await page.getByRole("list", { name: "Task types" }).waitFor();
}

export async function openLookUpType(stack: Stack, page: Page): Promise<void> {
  await openTypes(stack, page);
  await page.getByRole("link", { name: "Edit Look something up" }).click();
  await page.getByRole("button", { name: "Save" }).waitFor();
  await page.getByRole("region", { name: "How it does" }).getByRole("table").waitFor();
}

export async function openRules(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/settings/task-rules`);
  await page.getByRole("list", { name: "Rules" }).waitFor();
}

export async function openDemoRule(stack: Stack, page: Page): Promise<void> {
  await openRules(stack, page);
  await page.getByRole("link", { name: "Edit Make what they ask to see" }).click();
  await page.getByRole("button", { name: "Save" }).waitFor();
}

/** Saves docs/screenshots/tasks/. */
export async function shootTasks(
  stack: Stack,
  context: BrowserContext,
  shoot: Shoot,
): Promise<void> {
  const call = await apiCaller(stack, context);
  const suggestion = await seedSuggestion(call);
  await seedTasks(call);
  await shoot("list", (page) => openTasks(stack, page));
  await shoot("task", (page) => openSizeTask(stack, page));
  await shoot("suggestion", (page) => openSuggestion(stack, page, suggestion));
  await shoot("agents", (page) => openAgents(stack, page));
  await shoot("types", (page) => openTypes(stack, page));
  await shoot("type", (page) => openLookUpType(stack, page));
  await shoot("rules", (page) => openRules(stack, page));
  await shoot("rule", (page) => openDemoRule(stack, page));
}
