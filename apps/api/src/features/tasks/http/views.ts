/** Tasks and agents as people read them (CR-185). */
import { EVERY_FIELD, type Chosen } from "../../../http/lists/index.ts";
import type { z } from "@hono/zod-openapi";
import { addedByProduct, fieldsReadOf, isUnfinished, priorityOf, skipIn } from "@ce/core/tasks";
import { eq, taskRules } from "@ce/db";
import type { AgentRow, TaskContext, TaskRow, TaskViewer, TypeVersionRow } from "../context.ts";
import { awaitedBy, waitingFor, type Awaited } from "../links.ts";
import { suggestionOf } from "../improve/view.ts";
import {
  agentsById,
  historyOf,
  typesOfTasks,
  versionKey,
  type AgentAtWork,
  type TaskGroup,
} from "../list.ts";
import { typeVersion, type TaskType } from "../types/store.ts";
import { agentName } from "../work/answer.ts";
import { formOf } from "../work/brief.ts";
import type { agentsSchema, taskDetailSchema, taskSchema } from "./schemas.ts";
import type { typeSchema } from "./type-schemas.ts";

type Reading = Pick<TaskContext, "repository">;
type TaskView = z.infer<typeof taskSchema>;

function groupOf(task: TaskRow): TaskGroup {
  if (!isUnfinished(task.status)) return "done";
  if (task.needsPerson) return "needs_you";
  return task.status === "taken" ? "in_progress" : "waiting";
}

function namedAgent(agents: ReadonlyMap<string, AgentRow>, id: string | null) {
  const agent = id === null ? undefined : agents.get(id);
  return agent === undefined ? null : { id: agent.id, name: agentName(agent) };
}

const otherTask = ({ id, title, status }: TaskRow) => ({ id, title, status });

function taskView(
  task: TaskRow,
  type: TypeVersionRow | undefined,
  agents: ReadonlyMap<string, AgentRow>,
  awaited: readonly Awaited[] = [],
): TaskView {
  const { id, title, status, blockedReason, dueAt, companyId, contactId, threadId, tools } = task;
  const { needsApproval, forProspect, attempt, failures, agentNote, version, wakeAt } = task;
  const { createdBy, createdByAgent, createdAt, updatedAt, finishedAt } = task;
  return {
    id,
    type: { id: task.typeId, name: type?.name ?? "", version: task.typeVersion },
    title,
    status,
    group: groupOf(task),
    blockedReason,
    priority: priorityOf(task.priority),
    dueAt,
    companyId,
    contactId,
    threadId,
    tools,
    needsApproval,
    forProspect,
    agent: namedAgent(agents, task.agentId ?? (status === "open" ? null : task.lastAgentId)),
    userId: task.personId,
    skipped: status === "done" && contactId !== null ? skipIn(task.answers) : null,
    waitsFor: awaited.map((each) => otherTask(each.task)),
    heldUntil: status === "taken" ? wakeAt : null,
    retryAt: status === "blocked" ? wakeAt : null,
    attempt,
    failures,
    agentNote,
    version,
    createdBy,
    createdByAgent,
    createdAt,
    updatedAt,
    finishedAt,
  };
}

export async function taskViews(
  reading: Reading,
  rows: readonly TaskRow[],
  { wants }: Pick<Chosen, "wants"> = EVERY_FIELD,
): Promise<TaskView[]> {
  const [types, agents, awaited] = await Promise.all([
    typesOfTasks(reading, wants("type") ? rows : []),
    agentsById(
      reading,
      wants("agent") ? rows.flatMap(({ agentId, lastAgentId }) => [agentId, lastAgentId]) : [],
    ),
    awaitedBy(reading, wants("waitsFor") ? rows.map(({ id }) => id) : []),
  ]);
  return rows.map((row) =>
    taskView(row, types.get(versionKey(row.typeId, row.typeVersion)), agents, awaited.get(row.id)),
  );
}

export async function taskDetail(
  reading: Reading,
  viewer: TaskViewer,
  task: TaskRow,
): Promise<z.infer<typeof taskDetailSchema>> {
  const [type, history, awaited, waiting, suggestion, [rule]] = await Promise.all([
    typeVersion(reading.repository, task.typeId, task.typeVersion),
    historyOf(reading, task.id),
    awaitedBy(reading, [task.id]),
    waitingFor(reading, task.id, viewer),
    suggestionOf(reading, viewer, task),
    task.ruleId === null
      ? []
      : reading.repository.select(taskRules, { where: eq(taskRules.id, task.ruleId), limit: 1 }),
  ]);
  const agents = await agentsById(reading, [
    task.agentId,
    task.lastAgentId,
    ...history.map(({ agentId }) => agentId),
  ]);
  return {
    ...taskView(task, type, agents, awaited.get(task.id)),
    details: task.details,
    guide: type.guide,
    fields: [...formOf(task, type)],
    answers: task.answers,
    personNote: task.personNote,
    rule: rule === undefined ? null : { id: rule.id, name: rule.content.name },
    neededBy: waiting.map(otherTask),
    suggestion,
    history: history.map((line) => ({
      version: line.version,
      kind: line.kind,
      attempt: line.attempt,
      agent: namedAgent(agents, line.agentId),
      userId: line.userId,
      note: line.note,
      failed: line.failed,
      answers: line.answers,
      data: line.data,
      at: line.createdAt,
    })),
  };
}

export function agentView({
  agent,
  tasks,
  doneToday,
  sentBackToday,
}: AgentAtWork): z.infer<typeof agentsSchema>["items"][number] {
  const { id, userId, tools, typeIds, pausedAt, pausedBy, lastSeenAt, scheduled } = agent;
  return {
    id,
    name: agentName(agent),
    userId,
    tools,
    typeIds,
    state: pausedAt !== null ? "paused" : tasks.length > 0 ? "working" : "idle",
    pausedAt,
    pausedBy,
    lastSeenAt,
    scheduled,
    tasks: tasks.map((task) => ({ id: task.id, title: task.title, takenAt: task.takenAt })),
    doneToday,
    sentBackToday,
  };
}

export function typeView(type: TaskType): z.infer<typeof typeSchema> {
  const { content, ...rest } = type;
  const needed = fieldsReadOf(type.key).filter(({ required }) => required);
  return {
    ...content,
    ...rest,
    addable: !addedByProduct(type.key),
    needed: needed.map(({ name }) => name),
  };
}
