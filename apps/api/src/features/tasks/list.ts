/**
 * Reading tasks (CR-185): the four groups people see, each with why a task
 * stands there; one task with its history; and the agents at work.
 */
import { TASK_AGENT_ACTIVE_MINUTES, TASK_PAGE_SIZE } from "@ce/core/constants";
import { MS_PER_DAY, MS_PER_MINUTE } from "@ce/core/time";
import {
  and,
  asc,
  countAll,
  countDistinct,
  desc,
  eq,
  gt,
  inArray,
  inJsonList,
  isNotNull,
  or,
  taskAgents,
  taskHistory,
  taskPauses,
  tasks,
  taskTypeVersions,
  type Row,
} from "@ce/db";
import { visibleTo } from "./change.ts";
import {
  type AgentRow,
  type Condition,
  type TaskContext,
  type TaskRow,
  type TaskViewer,
  type TypeVersionRow,
} from "./context.ts";
import { WORKSPACE_PAUSE } from "./work/agents.ts";
import {
  BY_PAGE,
  defineList,
  listRead,
  readPage,
  type ItemFields,
  type ListQuery,
  type ListRead,
  type Page,
} from "../../http/lists/index.ts";

type Reading = Pick<TaskContext, "repository">;

export const TASK_GROUPS = Object.freeze(["needs_you", "in_progress", "waiting", "done"] as const);
export type TaskGroup = (typeof TASK_GROUPS)[number];

function inGroup(group: TaskGroup): Condition | undefined {
  switch (group) {
    case "needs_you":
      return and(inArray(tasks.status, ["review", "blocked"]), eq(tasks.needsPerson, true));
    case "in_progress":
      return eq(tasks.status, "taken");
    case "waiting":
      return and(inArray(tasks.status, ["open", "blocked"]), eq(tasks.needsPerson, false));
    case "done":
      return inArray(tasks.status, ["done", "failed", "cancelled"]);
  }
}

const TASK_LIST = { filters: {}, pageSize: TASK_PAGE_SIZE, legacy: BY_PAGE };

/** Waiting tasks stand in the order they are given out. */
const WAITING_TASKS = defineList({
  ...TASK_LIST,
  sorts: {
    given: [
      { field: "priority", column: tasks.priority },
      { field: "dueOrder", column: tasks.dueOrder },
      { field: "createdAt", column: tasks.createdAt },
      { field: "id", column: tasks.id },
    ],
  },
  defaultSort: "given",
});

/** The other groups stand newest change first. */
export const TASKS = defineList({
  ...TASK_LIST,
  sorts: {
    updatedAt: [
      { field: "updatedAt", column: tasks.updatedAt },
      { field: "id", column: tasks.id },
    ],
  },
  defaultSort: "-updatedAt",
});

/** The group decides the order, so the caller gives none. */
export const readOf = (group: TaskGroup, query: ListQuery, item?: ItemFields): ListRead<number> =>
  group === "waiting"
    ? listRead(WAITING_TASKS, { ...query, sort: undefined }, item)
    : listRead(TASKS, { ...query, sort: undefined }, item);

export interface TaskFilter {
  readonly group: TaskGroup;
  readonly typeId?: string | undefined;
  readonly companyId?: string | undefined;
  readonly contactId?: string | undefined;
  readonly threadId?: string | undefined;
}

const matching = ({ typeId, companyId, contactId, threadId }: Omit<TaskFilter, "group">) =>
  and(
    typeId === undefined ? undefined : eq(tasks.typeId, typeId),
    companyId === undefined ? undefined : eq(tasks.companyId, companyId),
    contactId === undefined ? undefined : eq(tasks.contactId, contactId),
    threadId === undefined ? undefined : eq(tasks.threadId, threadId),
  );

export async function listTasks(
  { repository }: Reading,
  viewer: TaskViewer,
  filter: TaskFilter,
  read: ListRead<number>,
): Promise<Page<TaskRow, number>> {
  return await readPage(
    repository,
    tasks,
    read,
    and(inGroup(filter.group), matching(filter), visibleTo(viewer)),
  );
}

/** How many tasks the person sees in each group. */
export async function countTasks(
  { repository }: Reading,
  viewer: TaskViewer,
): Promise<Record<TaskGroup, number>> {
  const count = async (group: TaskGroup) => {
    const [row] = await repository.aggregate(
      tasks,
      { count: countAll },
      { where: and(inGroup(group), visibleTo(viewer)), groupBy: [tasks.workspaceId] },
    );
    return row?.count ?? 0;
  };
  const [needsYou, inProgress, waiting, done] = await Promise.all(TASK_GROUPS.map(count));
  return {
    needs_you: needsYou ?? 0,
    in_progress: inProgress ?? 0,
    waiting: waiting ?? 0,
    done: done ?? 0,
  };
}

export async function historyOf(
  { repository }: Reading,
  taskId: string,
): Promise<Row<typeof taskHistory>[]> {
  return await repository.select(taskHistory, {
    where: eq(taskHistory.taskId, taskId),
    orderBy: [asc(taskHistory.version)],
  });
}

/** The agents with these ids, by id. */
export async function agentsById(
  { repository }: Reading,
  ids: readonly (string | null)[],
): Promise<Map<string, AgentRow>> {
  const wanted = [...new Set(ids.filter((id) => id !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await repository.select(taskAgents, { where: inJsonList(taskAgents.id, wanted) });
  return new Map(rows.map((row) => [row.id, row]));
}

/** The type versions these tasks are done by, by `<type>:<version>`. */
export async function typesOfTasks(
  { repository }: Reading,
  rows: readonly TaskRow[],
): Promise<Map<string, TypeVersionRow>> {
  const wanted = [...new Set(rows.map(({ typeId }) => typeId))];
  if (wanted.length === 0) return new Map();
  const versions = await repository.select(taskTypeVersions, {
    where: inJsonList(taskTypeVersions.typeId, wanted),
  });
  return new Map(versions.map((row) => [versionKey(row.typeId, row.version), row]));
}
export const versionKey = (typeId: string, version: number) => `${typeId}:${String(version)}`;

/** An agent with what it does now and has done today. */
export interface AgentAtWork {
  readonly agent: AgentRow;
  readonly tasks: readonly TaskRow[];
  readonly doneToday: number;
  /** Results of today that a check or a person sent back. */
  readonly sentBackToday: number;
}

/** The agents that called lately, hold a task or are paused, newest call first. */
export async function agentsAtWork(
  { repository, runtime }: Pick<TaskContext, "repository" | "runtime">,
  viewer: TaskViewer,
): Promise<AgentAtWork[]> {
  const now = runtime.now();
  const holding = and(eq(tasks.status, "taken"), isNotNull(tasks.agentId));
  const agents = await repository.select(taskAgents, {
    where: or(
      gt(taskAgents.lastSeenAt, now - TASK_AGENT_ACTIVE_MINUTES * MS_PER_MINUTE),
      isNotNull(taskAgents.pausedAt),
      inArray(taskAgents.id, repository.values(tasks, tasks.agentId, holding)),
    ),
    orderBy: [desc(taskAgents.lastSeenAt), asc(taskAgents.number)],
    limit: TASK_PAGE_SIZE + TASK_PAGE_SIZE,
  });
  const held = await repository.select(tasks, { where: and(holding, visibleTo(viewer)) });
  const lines = await repository.aggregate(
    taskHistory,
    {
      agentId: taskHistory.agentId,
      kind: taskHistory.kind,
      count: countDistinct(taskHistory.taskId),
    },
    {
      where: and(
        inJsonList(
          taskHistory.agentId,
          agents.map(({ id }) => id),
        ),
        gt(taskHistory.createdAt, now - MS_PER_DAY),
        inArray(taskHistory.kind, ["submitted", "finished", "needs_fixing"]),
      ),
      groupBy: [taskHistory.agentId, taskHistory.kind],
    },
  );
  const refused = await refusedToday(repository, now);
  const today = (agentId: string, kinds: readonly string[]) =>
    lines
      .filter((line) => line.agentId === agentId && kinds.includes(line.kind))
      .reduce((total, { count }) => total + count, 0);
  return agents.map((agent) => ({
    agent,
    tasks: held.filter(({ agentId }) => agentId === agent.id),
    doneToday: today(agent.id, ["submitted", "finished"]),
    sentBackToday:
      today(agent.id, ["needs_fixing"]) + refused.filter((id) => id === agent.id).length,
  }));
}

/** The agent of each result a person sent back or refused in the last day (CR-221). */
async function refusedToday(
  repository: TaskContext["repository"],
  now: number,
): Promise<(string | null)[]> {
  const refusals = and(
    gt(taskHistory.createdAt, now - MS_PER_DAY),
    inArray(taskHistory.kind, ["changes_asked", "rejected"]),
  );
  const decided = await repository.select(taskHistory, { where: refusals });
  const sent = await repository.select(taskHistory, {
    where: and(
      eq(taskHistory.kind, "submitted"),
      inArray(taskHistory.taskId, repository.values(taskHistory, taskHistory.taskId, refusals)),
    ),
    orderBy: [desc(taskHistory.version)],
  });
  return decided.map(
    ({ taskId, version }) =>
      sent.find((line) => line.taskId === taskId && line.version < version)?.agentId ?? null,
  );
}

/** What is paused as a whole: the workspace, people by user id, and types by id. */
export async function pausesOf({ repository }: Reading) {
  const scopes = (await repository.select(taskPauses)).map(({ scope }) => scope);
  return {
    workspace: scopes.includes(WORKSPACE_PAUSE),
    types: scopes.filter((scope) => scope.startsWith("tty_")),
    people: scopes.filter((scope) => scope !== WORKSPACE_PAUSE && !scope.startsWith("tty_")),
  };
}
