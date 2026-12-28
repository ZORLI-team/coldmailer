// CR-186: agents do the work in every workspace from the start, and its admins are told when work
// waits with no agent running. The Cron job's read goes across workspaces, so each test looks
// only at its own workspace's events.
import type { EventEnvelope } from "@ce/core/events";
import { eq, outboxEvents } from "@ce/db";
import { createLogger } from "@ce/core/logger";
import { newId, type Id } from "@ce/core/ids";
import { MS_PER_HOUR } from "@ce/core/time";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createEventRuntime } from "../../../events/runtime.ts";
import { queues } from "../../mailboxes/fixtures/mailboxes-api.ts";
import { workUnattended } from "../../notifications/reply-notices.ts";
import { eventOf } from "../fixtures/replies.ts";
import {
  addTask,
  answerOf,
  clock,
  db,
  send,
  team,
  useTasksApi,
  Worker,
  type AgentsView,
} from "../fixtures/tasks-api.ts";
import { agentsDo } from "../replies/setting.ts";
import { tellUnattended } from "./unattended.ts";

useTasksApi();

async function look(hoursLater: number): Promise<void> {
  clock.advance(hoursLater * MS_PER_HOUR);
  const runtime = createEventRuntime(env, { now: () => clock.now(), producers: queues.producers });
  await tellUnattended(
    runtime,
    createLogger({ correlationId: newId("cor"), sink: () => undefined }),
  );
}

const told = async (workspaceId: Id<"ws">) =>
  await db()
    .forWorkspace(workspaceId)
    .select(outboxEvents, { where: eq(outboxEvents.type, "tasks.unattended") });

describe("agents do the work from the start", () => {
  it("CR-186 a workspace that chose nothing gives replies, research and first emails to agents", async () => {
    const { workspaceId } = await team();
    const repository = db().forWorkspace(workspaceId);
    for (const key of [
      "read_reply",
      "answer_reply",
      "research_company",
      "write_first_email",
    ] as const)
      expect(await agentsDo(repository, key), key).toBe(true);
  });
});

describe("work that waits with no agent", () => {
  it("CR-186 the admins are told after two hours, once a day, with how many tasks wait", async () => {
    const { workspaceId, person } = await team();
    await addTask(person);
    await look(1);
    expect(await told(workspaceId)).toEqual([]);
    await look(1.1);
    const [event] = await told(workspaceId);
    expect(event?.payload).toEqual({ count: 1 });
    expect(workUnattended(eventOf(event as never) as EventEnvelope)).toMatchObject({
      kind: "tasks_late",
      audience: { kind: "admins" },
      data: { link: "/tasks" },
    });
    await look(3);
    expect(await told(workspaceId)).toHaveLength(1);
    await look(24);
    expect(await told(workspaceId)).toHaveLength(2);
  });

  it("CR-186 nobody is told while an agent asks for work", async () => {
    const { workspaceId, person } = await team();
    await addTask(person);
    clock.advance(1.5 * MS_PER_HOUR);
    await new Worker(person).take();
    await addTask(person, { title: "Another" });
    await look(1);
    expect(await told(workspaceId)).toEqual([]);
  });

  it("CR-186 the app sees whether an agent ever came, and what waits while none runs", async () => {
    const { person } = await team();
    const agents = async () => await answerOf<AgentsView>(send("GET", "/v1/task-agents", person));
    await addTask(person);
    expect(await agents()).toMatchObject({ connected: false, waiting: 1 });
    await new Worker(person).take();
    await addTask(person, { title: "Another" });
    expect(await agents()).toMatchObject({ connected: true, waiting: 0 });
    clock.advance(3 * MS_PER_HOUR);
    expect((await agents()).connected).toBe(true);
    expect((await agents()).waiting).toBeGreaterThan(0);
  });

  it("CR-253 the app sees when a run that a schedule started was last here, and not one a person started", async () => {
    const { person } = await team();
    const agents = async () => await answerOf<AgentsView>(send("GET", "/v1/task-agents", person));
    await new Worker(person).ask();
    expect(await agents()).toMatchObject({ connected: true, lastScheduledAt: null });
    clock.advance(MS_PER_HOUR);
    const at = clock.now();
    await new Worker(person).ask({ scheduled: true });
    expect((await agents()).items.map(({ scheduled }) => scheduled)).toContain(true);
    clock.advance(24 * MS_PER_HOUR);
    await new Worker(person).ask();
    expect((await agents()).lastScheduledAt).toBe(at);
  });

  it("CR-186 nobody is told of work a person paused", async () => {
    const { workspaceId, person } = await team();
    await addTask(person);
    const paused = await send("POST", "/v1/task-agents/pause", person, {
      scope: "workspace",
      paused: true,
    });
    expect(paused.status).toBe(200);
    await look(3);
    expect(await told(workspaceId)).toEqual([]);
  });
});
