/**
 * The task tests' harness (CR-185) over the mailboxes API's: a clock the
 * tests move, a fake web for quotes and links (no page is really asked
 * for), and short helpers for a person and for agents at work.
 */
import { newId, type Id } from "@ce/core/ids";
import type { TaskField, TaskTypeContent } from "@ce/core/tasks";
import { resourceScopes, tasks, threads, type ScopedTable } from "@ce/db";
import { createLogger } from "@ce/core/logger";
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, beforeEach, expect } from "vitest";
import type { z } from "@hono/zod-openapi";
import { recordingQueues } from "../../../events/fixtures/queues.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import {
  clock,
  db,
  member,
  provisionedWorkspace,
  send,
  useMailboxesApi,
  type As,
} from "../../mailboxes/fixtures/mailboxes-api.ts";
import { setOfferPageFetch, type PageFetch } from "../../offers/index.ts";
import type {
  agentsSchema,
  taskDetailSchema,
  taskPageSchema,
  taskSchema,
} from "../http/schemas.ts";
import { setTasksClock, wakeTasks } from "../index.ts";
import type { TaskOutcome } from "../work/answer.ts";

export { clock, db, member, provisionedWorkspace, send, type As };
export type TaskView = z.infer<typeof taskSchema>;
export type TaskDetailView = z.infer<typeof taskDetailSchema>;
export type TaskPageView = z.infer<typeof taskPageSchema>;
export type AgentsView = z.infer<typeof agentsSchema>;
export type TypeView = TaskTypeContent & { id: string; key: string; version: number; on: boolean };

export const MINUTE = 60_000;
export const DAY = 86_400_000;
export const PAGE = "https://shop.example.com/about";

/** The fake web: an address answers its page, a status alone, or nothing at all. */
const web = new Map<string, string | number>();
export const asked: string[] = [];

export function publish(address: string, page: string | number): void {
  web.set(address, page);
}

const fakeFetch: PageFetch = (input) => {
  asked.push(input);
  const page = web.get(input);
  if (new URL(input).pathname === "/robots.txt" && page === undefined)
    return Promise.resolve(new Response(null, { status: 404 }));
  if (page === undefined) return Promise.reject(new TypeError("no such host"));
  return Promise.resolve(
    typeof page === "number"
      ? new Response(null, { status: page })
      : new Response(page, { headers: { "Content-Type": "text/html" } }),
  );
};

export function useTasksApi(): void {
  useMailboxesApi();
  useTasksOnly();
}

/** The fake web and the clock alone, for a harness that brings the API itself. */
export function useTasksOnly(): void {
  const previous: { fetch?: PageFetch; clock?: () => number } = {};
  beforeAll(() => {
    previous.fetch = setOfferPageFetch(fakeFetch);
    previous.clock = setTasksClock(() => clock.now());
  });
  beforeEach(() => {
    web.clear();
    asked.length = 0;
    publish(PAGE, "<html><body><p>We are a team of 12 in Lyon.</p></body></html>");
  });
  afterAll(() => {
    if (previous.fetch !== undefined) setOfferPageFetch(previous.fetch);
    if (previous.clock !== undefined) setTasksClock(previous.clock);
  });
}

/** The answer's body when its status is `status`. */
export async function answerOf<Body>(
  response: Response | Promise<Response>,
  status = 200,
): Promise<Body> {
  const answered = await response;
  const text = await answered.text();
  expect(answered.status, text).toBe(status);
  return JSON.parse(text) as Body;
}

export async function refusedWith(response: Response | Promise<Response>, status: number) {
  const { error } = await answerOf<{ error: { code: string; details: Record<string, unknown> } }>(
    response,
    status,
  );
  return error;
}

export async function team(): Promise<{ workspaceId: Id<"ws">; person: As }> {
  const { workspaceId } = await provisionedWorkspace();
  return { workspaceId, person: member(workspaceId) };
}

export async function typesFor(person: As): Promise<TypeView[]> {
  return (await answerOf<{ items: TypeView[] }>(send("GET", "/v1/task-types", person))).items;
}

async function setSwitch(person: As, key: string, on: boolean): Promise<void> {
  const type = (await typesFor(person)).find((each) => each.key === key);
  const change = { version: type?.version, on };
  await answerOf(send("PATCH", `/v1/task-types/${type?.id ?? ""}`, person, change));
}

/** Switches off one of the product's own task types, so that a person does that work. */
export const switchOff = (person: As, key: string) => setSwitch(person, key, false);

/** Switches it on again. */
export const switchOn = (person: As, key: string) => setSwitch(person, key, true);

/** Adds a task; a lookup unless told otherwise. */
export async function addTask(person: As, over: Record<string, unknown> = {}): Promise<TaskView> {
  const body = { type: "look_something_up", title: `Look up ${crypto.randomUUID()}`, ...over };
  const { task } = await answerOf<{ task: TaskView }>(send("POST", "/v1/tasks", person, body), 201);
  return task;
}

export async function readTask(person: As, id: string): Promise<TaskDetailView> {
  return await answerOf(send("GET", `/v1/tasks/${id}`, person));
}

export async function decide(
  person: As,
  id: string,
  action: string,
  note?: string,
): Promise<TaskView> {
  const { version } = await readTask(person, id);
  return await answerOf(
    send("POST", `/v1/tasks/${id}/decision`, person, { action, version, note }),
  );
}

let requests = 0;
export const requestId = () => `request-${String((requests += 1))}`;

/** One agent under a person's sign-in, as a chat or a scheduled run would act. */
export class Worker {
  id: string | undefined;
  constructor(
    readonly person: As,
    readonly tools: string[] = [],
  ) {}

  async ask(over: Record<string, unknown> = {}): Promise<TaskOutcome> {
    const outcome = await answerOf<TaskOutcome>(
      send("POST", "/v1/tasks/next", this.person, {
        request_id: requestId(),
        agent: this.id,
        tools: this.tools,
        ...over,
      }),
    );
    this.id = outcome.agent?.id ?? this.id;
    return outcome;
  }

  /** Asks and gets a task. */
  async take(over: Record<string, unknown> = {}): Promise<{ id: string; attempt: number }> {
    const outcome = await this.ask(over);
    expect(outcome.code, outcome.message).toBe("task.taken");
    if (outcome.task === undefined) throw new Error("no task came with the answer");
    return { id: outcome.task.id, attempt: outcome.task.attempt };
  }

  private async call(path: string, body: Record<string, unknown>): Promise<TaskOutcome> {
    const sent = { agent: this.id, ...body };
    return await answerOf(send("POST", `/v1/tasks/${path}`, this.person, sent));
  }

  result(task: { id: string; attempt: number }, fields: unknown[], over = {}) {
    return this.call(`${task.id}/result`, { attempt: task.attempt, fields, finish: true, ...over });
  }
  hold(task: { id: string; attempt: number }) {
    return this.call(`${task.id}/hold`, { attempt: task.attempt });
  }
  giveBack(task: { id: string; attempt: number }, reason: string, over = {}) {
    const body = { attempt: task.attempt, reason, note: "I tried the search page.", ...over };
    return this.call(`${task.id}/give-back`, body);
  }
}

export const ANSWER = {
  name: "answer",
  value: "They are 12 people",
  source_url: PAGE,
  quote: "a team of 12",
};

export const field = (name: string, over: Partial<TaskField> = {}): TaskField => ({
  name,
  label: name,
  kind: "text",
  required: true,
  source: false,
  ...over,
});

/** The every-minute job, at the tests' time or `time`'s; the events it sends are kept. */
export async function minute(time: { now(): number } = clock): Promise<number> {
  const queues = recordingQueues();
  const runtime = createEventRuntime(env, {
    now: () => time.now(),
    producers: queues.producers,
  });
  const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });
  return await wakeTasks(runtime, logger);
}

/** A conversation in a mailbox that only `owner` may read. */
export async function privateThread(workspaceId: Id<"ws">, owner: string): Promise<string> {
  const database = db();
  const repository = database.forWorkspace(workspaceId);
  const mailboxId = newId("mbx");
  const threadId = newId("thr");
  await database.batch([
    repository.insert(resourceScopes, {
      resourceType: "mailbox",
      resourceId: mailboxId,
      scope: "personal",
      ownerId: owner,
    }),
    repository.insert(threads, {
      id: threadId,
      mailboxId,
      originMessageId: `<${threadId}@example.com>`,
      startedBy: "them",
      subject: "Hello",
      subjectKey: "hello",
      lastMessageAt: clock.now(),
    }),
  ]);
  return threadId;
}

export const rowsOf = async (workspaceId: Id<"ws">, table: ScopedTable = tasks) =>
  await db().forWorkspace(workspaceId).select(table);
