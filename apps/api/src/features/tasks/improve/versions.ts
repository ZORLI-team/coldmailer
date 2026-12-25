/**
 * How the versions of a task type compare (CR-185): for each, how many tasks
 * ended with it, how many of their results a person changed or turned down,
 * and how many went wrong on the way. Numbers only, so they hold for
 * everyone's mail and say nothing of it.
 */
import { TASK_RESULTS_DAYS, TASK_TYPE_VERSIONS_SHOWN } from "@ce/core/constants";
import { MS_PER_DAY } from "@ce/core/time";
import { and, countAll, desc, eq, gt, taskTypeVersions, tasks } from "@ce/db";
import { type Condition, type TaskContext } from "../context.ts";
import { contentOf, typeOf, type TaskType } from "../types/store.ts";
import { changedByPerson, ENDED, wentWrong } from "./cases.ts";

export interface VersionResults {
  readonly version: number;
  readonly content: TaskType["content"];
  readonly changedBy: string;
  readonly changedAt: number;
  readonly finished: number;
  readonly changed: number;
  readonly turnedDown: number;
  readonly wentWrong: number;
}

/** The type's newest versions, newest first, with the results of the last TASK_RESULTS_DAYS days. */
export async function versionsOf(
  { runtime, repository }: TaskContext,
  typeId: string,
): Promise<VersionResults[]> {
  const type = await typeOf({ db: runtime.db, repository }, typeId);
  const since = runtime.now() - TASK_RESULTS_DAYS * MS_PER_DAY;
  const count = async (which?: Condition) => {
    const rows = await repository.aggregate(
      tasks,
      { version: tasks.typeVersion, count: countAll },
      {
        where: and(eq(tasks.typeId, type.id), gt(tasks.finishedAt, since), ENDED, which),
        groupBy: [tasks.typeVersion],
      },
    );
    return new Map(rows.map((row) => [row.version, row.count]));
  };
  const [versions, finished, changed, turnedDown, wrong] = await Promise.all([
    repository.select(taskTypeVersions, {
      where: eq(taskTypeVersions.typeId, type.id),
      orderBy: [desc(taskTypeVersions.version)],
      limit: TASK_TYPE_VERSIONS_SHOWN,
    }),
    count(),
    count(and(eq(tasks.status, "done"), changedByPerson(repository, type.key))),
    count(eq(tasks.status, "failed")),
    count(wentWrong(repository)),
  ]);
  return versions.map((row) => ({
    version: row.version,
    content: contentOf(row),
    changedBy: row.changedBy,
    changedAt: row.createdAt,
    finished: finished.get(row.version) ?? 0,
    changed: changed.get(row.version) ?? 0,
    turnedDown: turnedDown.get(row.version) ?? 0,
    wentWrong: wrong.get(row.version) ?? 0,
  }));
}
