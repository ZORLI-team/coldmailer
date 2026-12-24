/**
 * The task job's one read across workspaces (CR-185): tasks Zorli must act
 * on by itself now (a hold that ended, a wait that is over, a Low task that
 * moves up), longest due first. Read-only and limited to `tasks`; each is
 * changed through the scoped repository of its workspace. It uses the
 * `tasks_wake` partial index.
 */
import { asc, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { tasks } from "../schema/tasks.ts";

export interface DueTask {
  readonly id: string;
  readonly workspaceId: string | null;
}

export interface TaskReader {
  /** At most `limit` tasks of every workspace due at `now` (epoch milliseconds). */
  due(now: number, limit: number): Promise<DueTask[]>;
}

export function createTaskReader(d1: D1Database): TaskReader {
  const db = drizzle(d1);
  return Object.freeze({
    due: (now: number, limit: number) =>
      db
        .select({ id: tasks.id, workspaceId: tasks.workspaceId })
        .from(tasks)
        .where(lte(tasks.wakeAt, now))
        .orderBy(asc(tasks.wakeAt))
        .limit(limit),
  });
}
