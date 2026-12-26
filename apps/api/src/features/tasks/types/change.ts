/**
 * Changing a task type (CR-185): a change adds a version. Open tasks nobody
 * has worked on move to it in the same batch; a task in progress keeps the
 * version it was taken with.
 */
import { TASK_LOW_RAISE_DAYS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { priorityRank, taskTypeContentSchema, type TaskTypeContent } from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import { MS_PER_DAY, MS_PER_MINUTE } from "@ce/core/time";
import {
  and,
  eq,
  gte,
  increment,
  taskTypes,
  taskTypeVersions,
  tasks,
  valueOf,
  type ScopedQuery,
} from "@ce/db";
import { isConflict } from "../change.ts";
import { TASK_ERRORS } from "../errors.ts";
import { assertFieldsKept } from "./needed.ts";
import { assertNameFree, typeOf, typesOf, type TaskType, type TypeContext } from "./store.ts";

export interface TypeChange {
  /** The version the change was made from. */
  readonly version: number;
  readonly on?: boolean | undefined;
  readonly content: { readonly [Key in keyof TaskTypeContent]?: TaskTypeContent[Key] | undefined };
}

/** Open tasks nobody has worked on follow their type to its new version. */
function followers(
  { repository }: Pick<TypeContext, "repository">,
  before: TaskType,
  after: TaskTypeContent,
  version: number,
): ScopedQuery<unknown>[] {
  const untouched = and(
    eq(tasks.typeId, before.id),
    eq(tasks.status, "open"),
    eq(tasks.typeVersion, before.version),
    eq(tasks.answers, {}),
  );
  // One that moved up, such as for an answer that waits for it, keeps its place.
  const following = and(
    untouched,
    eq(tasks.priorityChosen, false),
    gte(tasks.priority, priorityRank(before.content.priority)),
  );
  return [
    // A task that names tools of its own beside its type's keeps its list.
    repository.update(
      tasks,
      { tools: after.tools },
      and(untouched, eq(tasks.tools, before.content.tools)),
    ),
    // One told of when late still is (CR-221).
    repository.update(
      tasks,
      {
        wakeAt:
          after.priority === "low"
            ? increment(tasks.createdAt, TASK_LOW_RAISE_DAYS * MS_PER_DAY)
            : null,
      },
      and(following, eq(tasks.tellLate, false)),
    ),
    repository.update(tasks, { priority: priorityRank(after.priority) }, following),
    repository.update(
      tasks,
      {
        typeVersion: version,
        holdMs: after.holdMinutes * MS_PER_MINUTE,
        small: after.small,
        paid: after.paid,
        needsApproval: after.approval === "always" ? true : valueOf(tasks.forProspect),
      },
      untouched,
    ),
  ];
}

/** What saves `content` as the type's next version, in one batch with whatever else belongs to it. */
export function nextVersion(
  context: Pick<TypeContext, "repository" | "actor">,
  before: TaskType,
  content: TaskTypeContent,
): ScopedQuery<unknown>[] {
  const { repository, actor } = context;
  const version = before.version + 1;
  return [
    repository.update(taskTypes, { version }, eq(taskTypes.id, before.id)),
    // Two changes at once make the same version, and the second is refused whole.
    repository.insert(taskTypeVersions, {
      typeId: before.id,
      version,
      ...content,
      changedBy: actor,
    }),
    ...followers(context, before, content, version),
  ];
}

/** `content` as a version of this type may be: well formed, with the fields the product reads. */
export function checkedContent(before: TaskType, content: unknown): TaskTypeContent {
  const checked = parseWith(taskTypeContentSchema, content, { source: "task type" });
  assertFieldsKept(before.key, checked);
  return checked;
}

export const sameContent = (one: TaskTypeContent, other: TaskTypeContent): boolean =>
  JSON.stringify(taskTypeContentSchema.parse(one)) ===
  JSON.stringify(taskTypeContentSchema.parse(other));

/** Saves a change as the type's next version, or switches it on or off. */
export async function changeType(
  context: TypeContext,
  id: string,
  change: TypeChange,
): Promise<TaskType> {
  const { db, repository, now } = context;
  const types = await typesOf(context);
  const before = types.find((type) => type.id === id);
  if (before === undefined) throw new AppError(TASK_ERRORS.typeNotFound);
  if (before.version !== change.version) throw new AppError(TASK_ERRORS.typeChanged);
  const given = Object.entries<unknown>(change.content).filter(([, value]) => value !== undefined);
  const content = checkedContent(before, { ...before.content, ...Object.fromEntries(given) });
  assertNameFree(types, content.name, id);
  const on = change.on ?? before.on;
  const queries: ScopedQuery<unknown>[] = [
    ...(on === before.on
      ? []
      : [repository.update(taskTypes, { archivedAt: on ? null : now() }, eq(taskTypes.id, id))]),
    ...(sameContent(content, before.content) ? [] : nextVersion(context, before, content)),
  ];
  if (queries.length === 0) return before;
  try {
    await db.batch(queries);
  } catch (error) {
    throw isConflict(error) ? new AppError(TASK_ERRORS.typeChanged, { cause: error }) : error;
  }
  return await typeOf(context, id);
}
