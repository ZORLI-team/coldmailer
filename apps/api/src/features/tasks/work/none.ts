/** Why no task is ready for an agent (CR-185), and when to come back, in a sentence it can pass on. */
import {
  TASK_FOLLOW_SECONDS,
  TASK_NEXT_WAIT_SECONDS,
  TASK_PREPARE_MAX_SECONDS,
} from "@ce/core/constants";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  and,
  asc,
  eq,
  gte,
  inArray,
  inJsonList,
  isNotNull,
  isNull,
  notInArray,
  researchBatches,
  researchBriefs,
  taskPauses,
  taskSkips,
  tasks,
} from "@ce/db";
import { anyTask, visibleTo } from "../change.ts";
import type { AgentRow, Condition, TaskContext, TaskViewer } from "../context.ts";
import { suitable } from "./suitable.ts";

interface Nothing {
  readonly why: string;
  /** When a waiting task is tried again; null when nobody knows. */
  readonly readyAt: number | null;
  /** The next tasks are being made right now, so every agent asks again (CR-186). */
  readonly soon?: boolean;
}

/**
 * Whether tasks are on their way: research that was asked for has not begun,
 * or reads a company's pages before it asks an agent, and a finished task is
 * often followed by the next one, such as the first email after the research.
 */
async function onTheirWay({ repository, runtime }: TaskContext): Promise<boolean> {
  const since = (seconds: number) => runtime.now() - seconds * MS_PER_SECOND;
  const [done, asked, reading] = await Promise.all([
    repository.select(tasks, {
      where: and(eq(tasks.status, "done"), gte(tasks.updatedAt, since(TASK_FOLLOW_SECONDS))),
      limit: 1,
    }),
    repository.select(researchBatches, {
      where: and(
        eq(researchBatches.status, "running"),
        gte(researchBatches.createdAt, since(TASK_PREPARE_MAX_SECONDS)),
      ),
    }),
    repository.select(researchBriefs, {
      where: and(
        eq(researchBriefs.status, "running"),
        isNull(researchBriefs.handedOver),
        gte(researchBriefs.startedAt, since(TASK_PREPARE_MAX_SECONDS)),
      ),
      limit: 1,
    }),
  ]);
  const notBegun = asked.some(({ items }) => items.every(({ state }) => state !== "started"));
  return done.length > 0 || notBegun || reading.length > 0;
}

/** Enough open tasks to name the tools that are missing. */
const LOOKED_AT = 50;

export async function whyNone(
  context: TaskContext,
  agent: AgentRow,
  viewer: TaskViewer,
  { typeIds }: { readonly typeIds?: readonly string[] | undefined } = {},
): Promise<Nothing> {
  const { repository } = context;
  const open = await repository.select(tasks, {
    where: suitable(context, agent, viewer, typeIds),
    orderBy: [asc(tasks.priority)],
    limit: LOOKED_AT,
  });
  const lacking = new Set(
    open.flatMap(({ tools }) => tools.filter((tool) => !agent.tools.includes(tool))),
  );
  if (lacking.size > 0)
    return {
      why: `The tasks left need a tool you do not have: ${[...lacking].join(", ")}. The user can connect it, or another agent takes them.`,
      readyAt: null,
    };
  const mine = typeIds === undefined ? undefined : inJsonList(tasks.typeId, typeIds);
  const visible = async (where: Condition | undefined) =>
    await anyTask(context, and(where, visibleTo(viewer)));
  const some = async (where: Condition | undefined) => await visible(and(where, mine));
  if (await onTheirWay(context))
    return {
      why: "The next tasks are being prepared. Ask again in a moment.",
      readyAt: context.runtime.now() + TASK_NEXT_WAIT_SECONDS * MS_PER_SECOND,
      soon: true,
    };
  if (await some(and(eq(tasks.status, "open"), inPaused(context))))
    return {
      why: "The tasks left are of a type that is paused. A person can resume it.",
      readyAt: null,
    };
  const firstToWake = async (where: Condition) => {
    const [first] = await repository.select(tasks, {
      where: and(where, isNotNull(tasks.wakeAt), visibleTo(viewer), mine),
      orderBy: [asc(tasks.wakeAt)],
      limit: 1,
    });
    return first;
  };
  const soonest = await firstToWake(eq(tasks.blockedReason, "service_down"));
  if (soonest !== undefined)
    return {
      why: "The tasks left wait for a website or service that did not answer; they are tried again later.",
      readyAt: soonest.wakeAt,
    };
  if (await some(eq(tasks.needsPerson, true)))
    return { why: "The tasks left wait for a person, on the Tasks screen.", readyAt: null };
  if (await some(eq(tasks.blockedReason, "waits_for_task")))
    return { why: "The tasks left wait for other tasks to be done first.", readyAt: null };
  const later = await firstToWake(eq(tasks.blockedReason, "not_yet"));
  if (later !== undefined)
    return { why: "The tasks left start on a later day.", readyAt: later.wakeAt };
  if (await some(and(eq(tasks.status, "taken"), eq(tasks.agentId, agent.id))))
    return { why: "Only the tasks you hold are left. Send their results.", readyAt: null };
  if (await some(eq(tasks.status, "taken")))
    return { why: "Other agents are doing the tasks that are left.", readyAt: null };
  // Open, and yet not to be given to this agent.
  const givenBack = repository.values(taskSkips, taskSkips.taskId, eq(taskSkips.agentId, agent.id));
  if (await some(and(eq(tasks.status, "open"), inArray(tasks.id, givenBack))))
    return {
      why: "You gave the tasks that are left back. Another agent or a person can do them.",
      readyAt: null,
    };
  if (await visible(notInArray(tasks.status, ["done", "failed", "cancelled"])))
    return {
      why: "No task is left of the types you take. There are tasks of other types.",
      readyAt: null,
    };
  return { why: "The list is empty. All tasks are done.", readyAt: null };
}

const inPaused = ({ repository }: TaskContext): Condition =>
  repository.exists(taskPauses, eq(taskPauses.scope, tasks.typeId));
