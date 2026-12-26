/**
 * The research batch tests' harness (CR-121), on the review harness: a
 * workspace with a member, their shared persona and some companies; the
 * batch handler with recording research Workflows (each start lands in
 * `researchStarts`); delivering the queued events of a type to it; ending
 * a started run as research does (its brief, then its event); and putting
 * a company's domain on the do-not-contact list. Fake values only.
 */
import { createEvent, getEvent, type EventEnvelope } from "@ce/core/events";
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import { companies, dncDomains, eq, researchBriefs } from "@ce/db";
import { env } from "cloudflare:workers";
import { runHandler } from "../../../events/run-handler.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import type { ResearchRunParams } from "../../../workflows/research/index.ts";
import { queues } from "../../mailboxes/fixtures/mailboxes-api.ts";
import { researchBatchAdvancer } from "../research/handler.ts";
import {
  clock,
  companyIn,
  db,
  member,
  personaOf,
  provisionedWorkspace,
  researchStarts,
  send,
  type As,
} from "./review.ts";

/** Puts the company's domain on the workspace's do-not-contact list. */
export async function doNotContact(workspaceId: Id<"ws">, companyId: string): Promise<void> {
  const data = db();
  const workspace = data.forWorkspace(workspaceId);
  const [row] = await workspace.select(companies, { where: eq(companies.id, companyId) });
  if (row === undefined) throw new Error("no such company");
  await data.batch([
    workspace.insert(dncDomains, { domain: row.domain, source: "manual", addedBy: "test" }),
  ]);
}

export interface Research {
  personaVersion: number;
  waiting: number;
  waitingMore: boolean;
  batch: {
    id: string;
    status: string;
    stopReason: string | null;
    untilDone: boolean;
    startedBefore: number;
    skippedBefore: number;
    counts: Record<"queued" | "running" | "researched" | "failed" | "skipped", number>;
    items: { companyId: string; outcome: string; reason: string | null }[];
  } | null;
}

export const logger = createLogger({ correlationId: newId("cor"), sink: () => undefined });
export const runtime = () =>
  createEventRuntime(env, { now: () => clock.now(), producers: queues.producers });
const recording = {
  start(params: ResearchRunParams) {
    researchStarts.push(params);
    return Promise.resolve();
  },
  stop: () => Promise.resolve(),
  isRunning: () => Promise.resolve(true),
};
export const handler = researchBatchAdvancer({
  runtime: () => Promise.resolve(runtime()),
  runs: () => Promise.resolve(recording),
});
export const batchContext = () => ({ runtime: runtime(), logger, runs: recording });

export async function setUp(count: number) {
  const workspace = await provisionedWorkspace();
  const as = member(workspace.workspaceId);
  const persona = await personaOf(as);
  const ids: Id<"co">[] = [];
  for (let at = 0; at < count; at += 1) ids.push(await companyIn(workspace.workspaceId));
  return { ...workspace, as, persona, path: `/v1/personas/${persona.id}/research`, ids };
}

const delivered = new Set<string>();

/** Runs the batch handler for the workspace's queued events of `type` not delivered yet. */
export async function deliver(workspaceId: Id<"ws">, type: string) {
  const events = queues
    .all()
    .filter(
      (event) =>
        event.workspaceId === workspaceId && event.type === type && !delivered.has(event.id),
    );
  for (const event of events) {
    delivered.add(event.id);
    await runHandler(runtime(), event, handler, 1, logger);
  }
  return events;
}

export const startsIn = (workspaceId: Id<"ws">) =>
  researchStarts.filter((run) => run.workspaceId === workspaceId);

/** Ends a started run, or hands it to an agent, as research does, and delivers its event to the batch handler. */
export async function finish(
  workspaceId: Id<"ws">,
  run: ResearchRunParams,
  ending:
    | { status: "completed" }
    | { status: "waiting" }
    | { status: "failed" | "stopped"; reason: string },
) {
  const data = db();
  await data.batch([
    data.forWorkspace(workspaceId).update(
      researchBriefs,
      {
        status: ending.status,
        failureReason: "reason" in ending ? ending.reason : null,
        finishedAt: ending.status === "waiting" ? null : clock.now(),
      },
      eq(researchBriefs.companyId, run.companyId),
    ),
  ]);
  const base = {
    companyId: run.companyId,
    personaId: run.personaId,
    personaVersion: run.personaVersion,
    runId: run.runId,
  };
  const about = {
    workspaceId,
    subject: `company:${run.companyId}`,
    actor: run.actor,
    correlationId: run.correlationId,
  };
  const eventOf = (): EventEnvelope => {
    if (ending.status === "waiting")
      return createEvent(getEvent("research.handed_over", 1), { ...about, payload: base });
    if (ending.status === "completed")
      return createEvent(getEvent("research.completed", 1), {
        ...about,
        payload: { ...base, thin: false, thinReason: null, pagesRead: 2, evidence: 2 },
      });
    return createEvent(getEvent("research.failed", 1), {
      ...about,
      payload: { ...base, reason: ending.reason },
    });
  };
  const event = eventOf();
  await runHandler(runtime(), event, handler, 1, logger);
}

export async function read(path: string, as: As) {
  return await (await send("GET", path, as)).json<Research>();
}
