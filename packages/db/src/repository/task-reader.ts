/**
 * The task job's reads across workspaces (CR-185): tasks Zorli must act
 * on by itself now (a hold that ended, a wait that is over, a Low task that
 * moves up), the Low ones last, longest due first. Read-only and limited to `tasks`; each is
 * changed through the scoped repository of its workspace. It uses the
 * `tasks_wake` partial index. `unattended` names the workspaces whose open
 * tasks wait while no agent asks for work (CR-186), from the partial index
 * `tasks_open_age`.
 */
import { and, asc, eq, exists, gt, isNotNull, isNull, lte, not, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { taskAgents, taskAlerts } from "../schema/task-agents.ts";
import { tasks } from "../schema/tasks.ts";

export interface DueTask {
  readonly id: string;
  readonly workspaceId: string | null;
}

export interface TaskReader {
  /** At most `limit` tasks of every workspace due at `now` (epoch milliseconds). */
  due(now: number, limit: number): Promise<DueTask[]>;
  /** At most `limit` workspaces with a task open since `waitingSince`, no agent at work since then, not told since `toldSince`. */
  unattended(waitingSince: number, toldSince: number, limit: number): Promise<string[]>;
}

export function createTaskReader(d1: D1Database): TaskReader {
  const db = drizzle(d1);
  return Object.freeze({
    due: (now: number, limit: number) =>
      db
        .select({ id: tasks.id, workspaceId: tasks.workspaceId })
        .from(tasks)
        .where(lte(tasks.wakeAt, now))
        // Many Low tasks may move up at once: what ends a hold or tells of lateness goes first.
        .orderBy(sql`${tasks.status} = 'open' and not ${tasks.tellLate}`, asc(tasks.wakeAt))
        .limit(limit),
    unattended: async (waitingSince: number, toldSince: number, limit: number) => {
      const atWork = db
        .select({ id: taskAgents.id })
        .from(taskAgents)
        .where(
          and(
            eq(taskAgents.workspaceId, tasks.workspaceId),
            gt(taskAgents.lastSeenAt, waitingSince),
            isNull(taskAgents.pausedAt),
          ),
        );
      const told = db
        .select({ kind: taskAlerts.kind })
        .from(taskAlerts)
        .where(
          and(
            eq(taskAlerts.workspaceId, tasks.workspaceId),
            eq(taskAlerts.kind, "unattended"),
            gt(taskAlerts.toldAt, toldSince),
          ),
        );
      const rows = await db
        .select({ workspaceId: tasks.workspaceId })
        .from(tasks)
        .where(
          and(
            isNotNull(tasks.workspaceId),
            eq(tasks.status, "open"),
            lte(tasks.createdAt, waitingSince),
            not(exists(atWork)),
            not(exists(told)),
          ),
        )
        .groupBy(tasks.workspaceId)
        // More than one run takes: in no fixed order, so none is always left out.
        .orderBy(sql`random()`)
        .limit(limit);
      return rows.flatMap(({ workspaceId }) => (workspaceId === null ? [] : [workspaceId]));
    },
  });
}
