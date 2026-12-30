/**
 * A workspace's goals (CR-255): the ready-made ones, each replaced by the
 * workspace's own row once it changed or archived it, then the ones it
 * made. Saving a goal changes it for every offer that names it, from the
 * next task on; wins recorded before keep the names they had.
 */
import { GOALS_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { readyGoal, READY_GOALS, SELLING, type Goal, type GoalContent } from "@ce/core/goals";
import { newId } from "@ce/core/ids";
import { asc, eq, goals, type Database, type Row, type ScopedRepository } from "@ce/db";
import { GOAL_ERRORS } from "./errors.ts";

type GoalRow = Row<typeof goals>;

export interface WorkspaceGoal extends Goal {
  /** Whether it is as the product made it. */
  readonly ready: boolean;
  readonly archivedAt: number | null;
  readonly changedBy: string | null;
  readonly changedAt: number | null;
}

export interface GoalContext {
  readonly db: Database;
  readonly workspaceId: string;
  readonly actor: string;
  readonly now: () => number;
}

const ownGoal = (row: GoalRow): WorkspaceGoal => ({
  key: row.key,
  name: row.name,
  sells: row.sells,
  want: row.want,
  lookFor: row.lookFor,
  wins: row.wins,
  keeps: row.keeps,
  ready: false,
  archivedAt: row.archivedAt,
  changedBy: row.changedBy,
  changedAt: row.updatedAt,
});

const asMade = (goal: Goal): WorkspaceGoal => ({
  ...goal,
  ready: true,
  archivedAt: null,
  changedBy: null,
  changedAt: null,
});

/** Every goal, archived ones too: the ready-made first, then the workspace's own, oldest first. */
export async function goalsOf(repository: ScopedRepository): Promise<WorkspaceGoal[]> {
  const rows = await repository.select(goals, { orderBy: [asc(goals.createdAt), asc(goals.id)] });
  const own = new Map(rows.map((row) => [row.key, ownGoal(row)]));
  const ready = Object.entries(READY_GOALS).map(
    ([key, content]) => own.get(key) ?? asMade({ key, ...content }),
  );
  return [...ready, ...[...own.values()].filter(({ key }) => readyGoal(key) === null)];
}

/** The goal with this key, archived or not; null when there is none. */
export async function findGoal(
  repository: ScopedRepository,
  key: string,
): Promise<WorkspaceGoal | null> {
  const [row] = await repository.select(goals, { where: eq(goals.key, key), limit: 1 });
  if (row !== undefined) return ownGoal(row);
  const ready = readyGoal(key);
  return ready === null ? null : asMade(ready);
}

/** The goal an offer names; goals are never deleted, so a missing one can only be from before goals. */
export const goalNamed = async (repository: ScopedRepository, key: string): Promise<Goal> =>
  (await findGoal(repository, key)) ?? SELLING;

/** Refuses a goal that is not there or is archived. */
export async function assertUsable(repository: ScopedRepository, key: string): Promise<void> {
  const goal = await findGoal(repository, key);
  if (goal === null || goal.archivedAt !== null)
    throw new AppError(GOAL_ERRORS.unusable, { details: { goal: key } });
}

async function write(
  context: GoalContext,
  key: string,
  content: GoalContent,
  archivedAt: number | null,
): Promise<WorkspaceGoal> {
  const repository = context.db.forWorkspace(context.workspaceId);
  const { name, sells, want, lookFor } = content;
  const fields = {
    name,
    sells,
    want,
    lookFor,
    wins: [...content.wins],
    keeps: [...content.keeps],
    archivedAt,
    changedBy: context.actor,
  };
  const update = () => repository.update(goals, fields, eq(goals.key, key));
  let [row] = await update();
  if (row === undefined) {
    const own = await repository.select(goals);
    if (own.length >= GOALS_MAX) throw new AppError(GOAL_ERRORS.tooMany);
    [row] = await repository.insert(
      goals,
      { id: newId("gol"), key, ...fields },
      { ignoreConflicts: true },
    );
    // Someone made the same goal at the same moment: this save is the newer.
    row ??= (await update())[0];
  }
  if (row === undefined) throw new AppError(GOAL_ERRORS.notFound);
  return ownGoal(row);
}

/** Makes the goal, or changes the one with this key; an archived one comes back into use. */
export const saveGoal = (context: GoalContext, key: string, content: GoalContent) =>
  write(context, key, content, null);

/** Archives or restores a goal; offers that name it keep it. */
export async function setGoalArchived(
  context: GoalContext,
  key: string,
  archive: boolean,
): Promise<WorkspaceGoal> {
  const current = await findGoal(context.db.forWorkspace(context.workspaceId), key);
  if (current === null) throw new AppError(GOAL_ERRORS.notFound);
  if ((current.archivedAt !== null) === archive) return current;
  return await write(context, key, current, archive ? context.now() : null);
}
