/** The rule tests' helpers (CR-185): companies and people to be about, and what may start a rule. */
import { newId, type Id } from "@ce/core/ids";
import { createLogger } from "@ce/core/logger";
import type { TaskRuleContent } from "@ce/core/tasks";
import { asc, companies, contacts, taskRuleRuns, tasks } from "@ce/db";
import { env } from "cloudflare:workers";
import { recordingQueues } from "../../../events/fixtures/queues.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import type { TaskContext } from "../context.ts";
import type { Trigger } from "../rules/run.ts";
import { answerOf, clock, db, send, team, typesFor, type As } from "./tasks-api.ts";

export type RuleView = TaskRuleContent & {
  id: string;
  key: string;
  version: number;
  on: boolean;
  today: number;
  last: { outcome: string; at: number } | null;
};

export const rulesFor = async (person: As): Promise<RuleView[]> =>
  (await answerOf<{ items: RuleView[] }>(send("GET", "/v1/task-rules", person))).items;

export function contextFor(workspaceId: Id<"ws">): TaskContext {
  const runtime = createEventRuntime(env, {
    now: () => clock.now(),
    producers: recordingQueues().producers,
  });
  return {
    runtime,
    repository: runtime.db.forWorkspace(workspaceId),
    workspaceId,
    correlationId: newId("cor"),
    logger: createLogger({ correlationId: newId("cor"), sink: () => undefined }),
  };
}

export async function addCompany(workspaceId: Id<"ws">, name: string): Promise<Id<"co">> {
  const id = newId("co");
  await db()
    .forWorkspace(workspaceId)
    .insert(companies, {
      ...{ id, name, domain: `${id.toLowerCase()}.example`, status: "new" },
      ...{ source: "csv" as const, addedBy: "test" },
    });
  return id;
}

export async function addContact(
  workspaceId: Id<"ws">,
  companyId: string,
  name: string,
): Promise<Id<"ct">> {
  const id = newId("ct");
  const row = { id, companyId, name, email: `${id.toLowerCase()}@prospect.example` };
  await db()
    .forWorkspace(workspaceId)
    .insert(contacts, { ...row, status: "new", addedBy: "test" });
  return id;
}

/** A company that fits, about nobody, unless told otherwise; each is another happening. */
export const trigger = (over: Partial<Trigger> = {}): Trigger => ({
  start: "company_fits",
  cause: newId("co"),
  companyId: null,
  contactId: null,
  conversation: null,
  personaId: null,
  campaignId: null,
  label: null,
  wantsToSee: false,
  date: null,
  ...over,
});

export const step = (typeId: string, over = {}) => ({
  typeId,
  title: "Check {company}",
  details: "Read what {person} wrote on {date}.",
  after: [],
  userId: null,
  forProspect: false,
  ...over,
});

export const content = (typeId: string, over: Partial<TaskRuleContent> = {}): TaskRuleContent => ({
  name: "Check a company that fits",
  start: "company_fits",
  labels: [],
  wantsToSee: false,
  personaIds: [],
  campaignIds: [],
  steps: [step(typeId)],
  askFirst: false,
  perDay: 20,
  waitDays: 7,
  answerWaitsHours: null,
  ...over,
});

export interface Setup {
  readonly workspaceId: Id<"ws">;
  readonly person: As;
  readonly rule: RuleView;
  readonly typeId: string;
}

/** A workspace with one rule of its own, switched on. */
export async function withRule(over: Partial<TaskRuleContent> = {}): Promise<Setup> {
  const { workspaceId, person } = await team();
  const type = (await typesFor(person)).find(({ key }) => key === "look_something_up");
  const typeId = type?.id ?? "";
  const body = { ...content(typeId, over), on: true };
  const rule = await answerOf<RuleView>(send("POST", "/v1/task-rules", person, body), 201);
  return { workspaceId, person, rule, typeId };
}

export const tasksOf = (workspaceId: Id<"ws">) =>
  db()
    .forWorkspace(workspaceId)
    .select(tasks, { orderBy: [asc(tasks.createdAt), asc(tasks.id)] });

export const runsOf = (workspaceId: Id<"ws">) =>
  db().forWorkspace(workspaceId).select(taskRuleRuns);
