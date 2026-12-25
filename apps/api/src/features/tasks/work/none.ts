/** Why no task is ready for an agent (CR-185), and when to come back, in a sentence it can pass on. */
import {
  TASK_EMAILS_AHEAD_DAYS,
  TASK_FOLLOW_SECONDS,
  TASK_NEXT_WAIT_SECONDS,
  TASK_PREPARE_MAX_SECONDS,
} from "@ce/core/constants";
import {
  and,
  asc,
  countAll,
  eq,
  gte,
  inJsonList,
  isNotNull,
  isNull,
  researchBatches,
  researchBriefs,
  taskPauses,
  tasks,
} from "@ce/db";
import { visibleTo } from "../change.ts";
import type { AgentRow, Condition, TaskContext, TaskViewer } from "../context.ts";
import { suitable } from "./suitable.ts";

const MS_PER_SECOND = 1000;

interface Nothing {
  readonly why: string;
  /** When a waiting task is tried again; null when nobody knows. */
  readonly readyAt: number | null;
  /** The next tasks are being made right now, so every agent asks again (CR-186). */
  readonly soon?: boolean;
}

/**
 * Whether tasks are on their way: research that was asked for has not begun,
 * or reads a company's pages before it asks an agent, and a finished task is often followed by the next one, such
 * as the first email after the research.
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
  {
    typeIds,
    notNow = [],
  }: {
    readonly typeIds?: readonly string[] | undefined;
    /** Types held back while enough of their work is ready. */
    readonly notNow?: readonly string[];
  } = {},
): Promise<Nothing> {
  const { repository } = context;
  const open = await repository.select(tasks, {
    where: suitable(context, agent, viewer, typeIds, notNow),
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
  const count = async (where: Condition | undefined) => {
    const [row] = await repository.aggregate(
      tasks,
      { count: countAll },
      { where: and(where, visibleTo(viewer), mine), groupBy: [tasks.workspaceId] },
    );
    return row?.count ?? 0;
  };
  if (notNow.length > 0 && (await count(openOf(notNow))) > 0)
    return {
      why: `Enough first emails are ready for the next ${String(TASK_EMAILS_AHEAD_DAYS)} days of sending. Research and writing go on once a person has approved some in Review and they have gone out.`,
      readyAt: null,
    };
  if (await onTheirWay(context))
    return {
      why: "The next tasks are being prepared. Ask again in a moment.",
      readyAt: context.runtime.now() + TASK_NEXT_WAIT_SECONDS * MS_PER_SECOND,
      soon: true,
    };
  const paused = await count(and(eq(tasks.status, "open"), inPaused(context)));
  if (paused > 0)
    return {
      why: "The tasks left are of a type that is paused. A person can resume it.",
      readyAt: null,
    };
  const [soonest] = await repository.select(tasks, {
    where: and(
      eq(tasks.blockedReason, "service_down"),
      isNotNull(tasks.wakeAt),
      visibleTo(viewer),
      mine,
    ),
    orderBy: [asc(tasks.wakeAt)],
    limit: 1,
  });
  if (soonest !== undefined)
    return {
      why: "The tasks left wait for a website or service that did not answer; they are tried again later.",
      readyAt: soonest.wakeAt,
    };
  if ((await count(eq(tasks.needsPerson, true))) > 0)
    return { why: "The tasks left wait for a person, on the Tasks screen.", readyAt: null };
  if ((await count(eq(tasks.blockedReason, "waits_for_task"))) > 0)
    return { why: "The tasks left wait for other tasks to be done first.", readyAt: null };
  if ((await count(eq(tasks.status, "taken"))) > 0)
    return { why: "Other agents are doing the tasks that are left.", readyAt: null };
  return { why: "The list is empty. All tasks are done.", readyAt: null };
}

const openOf = (typeIds: readonly string[]): Condition | undefined =>
  and(eq(tasks.status, "open"), inJsonList(tasks.typeId, typeIds));

const inPaused = ({ repository }: TaskContext): Condition =>
  repository.exists(taskPauses, eq(taskPauses.scope, tasks.typeId));
