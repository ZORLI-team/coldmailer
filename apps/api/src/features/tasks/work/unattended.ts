/**
 * Work that waits while no agent is running (CR-186): the workspace's
 * admins are told once in TASK_UNATTENDED_AGAIN_HOURS. The product has nobody
 * else to do it, so silence would look like a product that stopped. Work
 * that a person paused waits on purpose and is not told.
 */
import {
  TASK_SWEEP_BATCH,
  TASK_UNATTENDED_AGAIN_HOURS,
  TASK_UNATTENDED_CHECK_MINUTES,
  TASK_UNATTENDED_HOURS,
} from "@ce/core/constants";
import { toAppError } from "@ce/core/errors";
import { createEvent, getEvent } from "@ce/core/events";
import { parseId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_HOUR, MS_PER_MINUTE } from "@ce/core/time";
import {
  and,
  countAll,
  desc,
  eq,
  gt,
  isNull,
  lte,
  notInArray,
  taskAgents,
  taskAlerts,
  tasks,
} from "@ce/db";
import { commitAndDispatch } from "../../../events/publish.ts";
import type { EventRuntime } from "../../../events/runtime.ts";
import { isWorkspaceActive } from "../../../platform/provisioning/directory.ts";
import { type TaskContext } from "../context.ts";
import { pausesOf } from "../list.ts";

const waitingSince = (now: number) => now - TASK_UNATTENDED_HOURS * MS_PER_HOUR;

/** How many tasks an agent could take now, listed at or before `since`. */
async function waiting(context: TaskContext, since: number): Promise<number> {
  const { repository } = context;
  const paused = await pausesOf(context);
  if (paused.workspace) return 0;
  const [row] = await repository.aggregate(
    tasks,
    { count: countAll },
    {
      where: and(
        eq(tasks.status, "open"),
        lte(tasks.createdAt, since),
        paused.types.length === 0 ? undefined : notInArray(tasks.typeId, [...paused.types]),
      ),
      groupBy: [tasks.workspaceId],
    },
  );
  return row?.count ?? 0;
}

/**
 * Whether any agent ever asked for work here, what waits now while none is
 * running, and when one last came by a schedule (CR-253).
 */
export async function unattendedNow(
  context: TaskContext,
): Promise<{ connected: boolean; waiting: number; lastScheduledAt: number | null }> {
  const { repository, runtime } = context;
  const now = runtime.now();
  const [last] = await repository.select(taskAgents, {
    orderBy: [desc(taskAgents.lastSeenAt)],
    limit: 1,
  });
  const [running] = await repository.select(taskAgents, {
    where: and(isNull(taskAgents.pausedAt), gt(taskAgents.lastSeenAt, waitingSince(now))),
    limit: 1,
  });
  const [scheduled] = await repository.select(taskAgents, {
    where: eq(taskAgents.scheduled, true),
    orderBy: [desc(taskAgents.lastSeenAt)],
    limit: 1,
  });
  return {
    connected: last !== undefined,
    waiting: running === undefined ? await waiting(context, now) : 0,
    lastScheduledAt: scheduled?.lastSeenAt ?? null,
  };
}

async function tell(context: TaskContext): Promise<boolean> {
  const { runtime, repository, workspaceId, correlationId, logger } = context;
  if (!(await isWorkspaceActive(runtime.db, workspaceId))) return false;
  const count = await waiting(context, waitingSince(runtime.now()));
  if (count === 0) return false;
  const event = createEvent(
    getEvent("tasks.unattended"),
    {
      workspaceId,
      subject: `workspace:${workspaceId}`,
      actor: "system",
      correlationId: parseId(correlationId, "cor"),
      causationId: null,
      payload: { count },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  const uow = repository
    .unitOfWork()
    .add(repository.delete(taskAlerts, eq(taskAlerts.kind, "unattended")))
    .add(repository.insert(taskAlerts, { kind: "unattended", toldAt: runtime.now() }));
  await commitAndDispatch(runtime, uow, [event], logger);
  return true;
}

/** Tells every workspace whose work waits with no agent; answers how many were told. */
export async function tellUnattended(runtime: EventRuntime, logger: Logger): Promise<number> {
  const now = runtime.now();
  const quiet = await runtime.tasks.unattended(
    waitingSince(now),
    now - TASK_UNATTENDED_AGAIN_HOURS * MS_PER_HOUR,
    TASK_SWEEP_BATCH,
  );
  let told = 0;
  for (const id of quiet) {
    const workspaceId = parseId(id, "ws");
    const repository = runtime.db.forWorkspace(workspaceId);
    const correlationId = runtime.newId("cor");
    try {
      if (await tell({ runtime, repository, workspaceId, correlationId, logger })) told += 1;
    } catch (error) {
      const { code, kind } = toAppError(error);
      logger.error("unattended tasks not told", { workspaceId, code, kind });
    }
  }
  if (told > 0) logger.info("unattended tasks told", { told });
  return told;
}

/** The Cron job: every TASK_UNATTENDED_CHECK_MINUTES of the every-minute trigger. */
export async function unattendedJob(runtime: EventRuntime, logger: Logger): Promise<number> {
  const minute = Math.floor(runtime.now() / MS_PER_MINUTE);
  return minute % TASK_UNATTENDED_CHECK_MINUTES === 0 ? await tellUnattended(runtime, logger) : 0;
}
