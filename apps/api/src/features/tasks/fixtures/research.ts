/**
 * Research as tasks (CR-185), over research's harness (the fake web, local
 * R2 and the Workflow itself) and the task API's: a company is researched,
 * its events run, and agents fill in the form.
 */
import type { Id } from "@ce/core/ids";
import { newId } from "@ce/core/ids";
import { asc, deadLetters, eq, outboxEvents, researchBriefs, tasks, type Row } from "@ce/db";
import { introspectWorkflowInstance } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect } from "vitest";
import { deliver } from "../../../events/fixtures/messages.ts";
import { handlers } from "../../../events/handlers/index.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import {
  companyIn,
  northwindDomain,
  northwindSite,
  queues,
  researchOf,
  starter,
  useResearch,
} from "../../../workflows/research/fixtures/research.ts";
import type { ResearchRunParams } from "../../../workflows/research/params.ts";
import { startResearch } from "../../../workflows/research/start.ts";
import { useContacts } from "../../contacts/fixtures/contacts.ts";
import { fitOf } from "../../fit/index.ts";
import { CONTENT, created } from "../../personas/fixtures/personas.ts";
import { eventOf, takeWork } from "./replies.ts";
import {
  clock,
  db,
  decide,
  member,
  provisionedWorkspace,
  typesFor,
  useTasksOnly,
  type As,
} from "./tasks-api.ts";

/** The fake web, clock and resolver: a domain takes mail only once a test gives it an MX record. */
export function useResearchTasks(): void {
  useResearch();
  useContacts();
  useTasksOnly();
}

export interface Study {
  readonly workspaceId: Id<"ws">;
  readonly person: As;
  readonly companyId: Id<"co">;
  readonly personaId: Id<"prs">;
  readonly personaVersion: number;
  readonly domain: string;
}

const list = (...values: string[]) => ({ values, why: null });

/** The persona of these tests: no place or size the site cannot show, one question of each kind. */
export const ASKING = {
  ...CONTENT,
  companies: { ...CONTENT.companies, employeesMin: null, employeesMax: null, locations: [] },
  disqualifiers: list("They only serve public bodies"),
  mustHaves: list("Bills its clients every month"),
};

/** A company with a site, a persona that asks about it, and agents that research. */
export async function study(
  persona: Record<string, unknown> = ASKING,
  sells?: (person: As) => Promise<string>,
): Promise<Study> {
  const domain = northwindDomain();
  northwindSite(domain);
  const { workspaceId } = await provisionedWorkspace();
  const person = member(workspaceId);
  const { id, version } = await created(person, {
    ...persona,
    ...(sells === undefined ? {} : { offerId: await sells(person) }),
  });
  const companyId = await companyIn(workspaceId, domain);
  return {
    workspaceId,
    person,
    companyId,
    personaId: id as Id<"prs">,
    personaVersion: version,
    domain,
  };
}

const RELEVANT = new Set([
  "research.started",
  "research.handed_over",
  "research.completed",
  "task.finished",
  "task.failed",
  "task.cancelled",
]);
const seen = new Set<string>();

/** Runs the events of tasks and of research, those that follow, and the Workflows they start, to their end. */
export async function settle(
  { workspaceId, companyId }: Pick<Study, "workspaceId" | "companyId">,
  redeliver = false,
): Promise<void> {
  const runtime = createEventRuntime(env, {
    now: () => clock.now(),
    producers: queues.producers,
    handlers,
  });
  let again = redeliver;
  for (let round = 0; round < 10; round += 1) {
    const rows = await db()
      .forWorkspace(workspaceId)
      .select(outboxEvents, { orderBy: [asc(outboxEvents.occurredAt), asc(outboxEvents.id)] });
    const due = rows.filter(({ id, type }) => RELEVANT.has(type) && (again || !seen.has(id)));
    if (due.length === 0) return;
    again = false;
    for (const row of due) {
      seen.add(row.id);
      expect(await deliver(runtime, eventOf(row)), row.type).toMatchObject({ acked: true });
      if (row.type !== "task.finished" && row.type !== "task.failed") continue;
      // A first email's end changes nothing in the run.
      const task = (await taskRows(workspaceId)).findLast(
        (each) => each.companyId === companyId && each.contactId === null,
      );
      if (task === undefined || row.subject !== `task:${task.id}`) continue;
      const [brief] = await db()
        .forWorkspace(workspaceId)
        .select(researchBriefs, { where: eq(researchBriefs.runId, task.runId ?? "") });
      if (brief === undefined) continue;
      const goesOn = `${brief.runId}-${String(task.version)}`;
      await (
        await introspectWorkflowInstance(env.RESEARCH_WORKFLOW, goesOn)
      ).waitForStatus("complete");
    }
    const failed = await db().forWorkspace(workspaceId).select(deadLetters);
    // The product's notices need its sign-in service, which no test has.
    const ours = failed.filter(({ handler }) => !handler.startsWith("notifications."));
    expect(ours.map(({ handler, errorCode }) => `${handler}: ${errorCode}`)).toEqual([]);
  }
  throw new Error("the events never came to an end");
}

/** Researches the company, up to the task for an agent. */
export async function research(each: Study): Promise<ResearchRunParams> {
  const { workspaceId, companyId, personaId, person } = each;
  const params = await startResearch(starter(), {
    workspaceId,
    companyId,
    personaId,
    actor: person.userId,
    correlationId: newId("cor"),
  });
  const instance = await introspectWorkflowInstance(env.RESEARCH_WORKFLOW, params.runId);
  await instance.waitForStatus("complete");
  await settle(each);
  return params;
}

export async function taskRows(workspaceId: Id<"ws">): Promise<Row<typeof tasks>[]> {
  return await db()
    .forWorkspace(workspaceId)
    .select(tasks, { orderBy: [asc(tasks.createdAt), asc(tasks.id)] });
}

export const fitFor = ({ workspaceId, companyId, personaId }: Study) =>
  fitOf(db().forWorkspace(workspaceId), companyId, personaId);

const found = (name: string, value: unknown, source_url: string, quote: string) => ({
  name,
  value,
  source_url,
  quote,
});

/** What a careful agent answers for the site; `over` replaces an answer, null leaves it out. */
export function answers(
  { domain }: Pick<Study, "domain">,
  over: Record<string, Record<string, unknown> | null> = {},
): Record<string, unknown>[] {
  const page = (path: string) => `https://${domain}${path}`;
  const all: Record<string, unknown>[] = [
    { name: "rules_out_1", not_found: true },
    found("must_have_1", true, page("/"), "We are a creative studio"),
    found("must_have_2", true, page("/services"), "Every client gets one invoice a month"),
    { name: "summary", value: "A creative studio in Leeds and Austin on monthly retainers." },
    found("team_size", "about 60 people", page("/"), "a creative studio of about 60 people"),
    found("hiring", ["Billing Coordinator"], page("/careers"), "Now hiring: Billing Coordinator."),
    found("signal_1", true, page("/careers"), "You will chase invoices and keep our books tidy."),
  ];
  const given = new Set(all.map(({ name }) => String(name)));
  const more = Object.entries(over).flatMap(([name, answer]) =>
    given.has(name) || answer === null ? [] : [{ name, ...answer }],
  );
  const kept = all.flatMap((answer) => {
    const name = String(answer["name"]);
    if (!(name in over)) return [answer];
    const other = over[name];
    return other == null ? [] : [{ name, ...other }];
  });
  return [...kept, ...more];
}

/** The next agent takes the task and sends these answers; everything that follows happens. */
export async function researchedAs(each: Study, fields: unknown[]) {
  const { worker, task } = await takeWork(each.person);
  const outcome = await worker.result(task, fields);
  await settle(each);
  return outcome;
}

/** Any company of a workspace, and the persona it is researched for. */
export interface Researchable extends Pick<Study, "workspaceId" | "companyId" | "domain"> {
  readonly persona: { readonly id: Id<"prs">; readonly actor: string };
}
export type Over = Parameters<typeof answers>[1];

/**
 * An agent does the company's open research task with `answers`: what the
 * form does not ask is left out, a question with no answer is not found,
 * and a person says yes where nobody can decide from the pages.
 */
export async function doResearch(each: Researchable, over: Over = {}): Promise<void> {
  const { workspaceId, companyId, persona } = each;
  const person = { workspaceId, userId: persona.actor };
  const type = (await typesFor(person)).find(({ key }) => key === "research_company");
  const { worker, task, work } = await takeWork(person, [type?.id ?? ""]);
  const asked = new Map(work.fields.map((field) => [field.name, field]));
  const found = answers(each, over).filter(({ name }) => asked.has(String(name)));
  const open = [...asked.keys()].filter(
    (name) => /^(rules_out|must_have)_/.test(name) && !found.some((one) => one["name"] === name),
  );
  const outcome = await worker.result(task, [
    ...found,
    ...open.map((name) => ({ name, not_found: true })),
  ]);
  expect(outcome.ok, `${outcome.message} ${JSON.stringify(outcome.fields)}`).toBe(true);
  if (outcome.task?.status !== "done") await decide(person, task.id, "approve");
  await settle({ workspaceId, companyId });
}

/** Researches the company from start to end; answers the run and where it ended. */
export async function researched(each: Researchable, over: Over = {}) {
  const { workspaceId, companyId, persona } = each;
  const params = await startResearch(starter(), {
    workspaceId,
    companyId,
    personaId: persona.id,
    actor: persona.actor,
    correlationId: newId("cor"),
  });
  const instance = await introspectWorkflowInstance(env.RESEARCH_WORKFLOW, params.runId);
  await instance.waitForStatus("complete");
  await settle(each);
  const waiting = async () => (await researchOf(workspaceId, companyId, persona.id)).brief?.status;
  if ((await waiting()) === "waiting") await doResearch(each, over);
  return { params, status: await waiting() };
}

/** Answers that turn a company away, for the reason `quote` gives. */
export const TURNED_AWAY = ({ domain }: Pick<Study, "domain">): Over => ({
  must_have_1: {
    value: false,
    source_url: `https://${domain}/services`,
    quote: "Retainers start at three months",
  },
});
