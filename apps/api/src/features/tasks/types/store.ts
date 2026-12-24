/**
 * A workspace's task types (CR-185): data it changes, not code. The starter
 * types are written the first time the workspace's types are read. A change
 * adds a version. Open tasks nobody has worked on move to it in the same
 * batch; a task in progress keeps the version it was taken with.
 */
import { TASK_LOW_RAISE_DAYS, TASK_TYPES_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import {
  priorityRank,
  STARTER_TASK_TYPES,
  taskTypeContentSchema,
  type TaskTypeContent,
} from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import {
  and,
  asc,
  eq,
  increment,
  taskTypes,
  taskTypeVersions,
  tasks,
  valueOf,
  type Database,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { isConflict } from "../change.ts";
import { MS_PER_DAY, MS_PER_MINUTE, type TypeVersionRow } from "../context.ts";
import { TASK_ERRORS } from "../errors.ts";
import { assertFieldsKept } from "./needed.ts";

type TypeRow = Row<typeof taskTypes>;

/** A task type at its newest version. */
export interface TaskType {
  readonly id: string;
  readonly key: string;
  readonly version: number;
  readonly on: boolean;
  readonly content: TaskTypeContent;
  readonly changedBy: string;
  readonly changedAt: number;
}

export interface TypeContext {
  readonly db: Database;
  readonly repository: ScopedRepository;
  readonly actor: string;
  readonly now: () => number;
}

const STARTER_AUTHOR = "system";

export function contentOf(row: TypeVersionRow): TaskTypeContent {
  const { name, description, guide, fields, tools, approval } = row;
  const { priority, holdMinutes, paid, small } = row;
  return {
    name,
    description,
    guide,
    fields,
    tools,
    approval,
    priority,
    holdMinutes,
    paid,
    small,
  };
}

function newType(
  repository: ScopedRepository,
  key: string | null,
  content: TaskTypeContent,
  changedBy: string,
) {
  const id = newId("tty");
  const type = { id, key: key ?? id, version: 1, archivedAt: null };
  return {
    id,
    type: repository.insert(taskTypes, type),
    version: repository.insert(taskTypeVersions, { typeId: id, version: 1, ...content, changedBy }),
  };
}

/** Writes the starter types a workspace does not have yet; safe to run twice at once. */
async function addStarters(
  { db, repository }: Pick<TypeContext, "db" | "repository">,
  existing: readonly TypeRow[],
): Promise<void> {
  const have = new Set(existing.map((type) => type.key));
  for (const { key, content } of STARTER_TASK_TYPES.filter((starter) => !have.has(starter.key))) {
    const { type, version } = newType(repository, key, content, STARTER_AUTHOR);
    try {
      await db.batch([type, version]);
    } catch (error) {
      // Another call wrote it at the same moment.
      if (!isConflict(error)) throw error;
    }
  }
}

const hasAllStarters = (rows: readonly TypeRow[]) =>
  STARTER_TASK_TYPES.every(({ key }) => rows.some((row) => row.key === key));

/** Every task type of the workspace at its newest version, switched off ones too, oldest first. */
export async function typesOf(
  context: Pick<TypeContext, "db" | "repository">,
): Promise<TaskType[]> {
  const { repository } = context;
  const read = () =>
    repository.select(taskTypes, { orderBy: [asc(taskTypes.createdAt), asc(taskTypes.id)] });
  let rows = await read();
  if (!hasAllStarters(rows)) {
    await addStarters(context, rows);
    rows = await read();
  }
  const newest = await repository.select(taskTypeVersions, {
    where: repository.exists(
      taskTypes,
      and(
        eq(taskTypes.id, taskTypeVersions.typeId),
        eq(taskTypes.version, taskTypeVersions.version),
      ),
    ),
  });
  const versions = new Map(newest.map((version) => [version.typeId, version]));
  return rows.flatMap((row) => {
    const version = versions.get(row.id);
    return version === undefined ? [] : [viewOf(row, version)];
  });
}

function viewOf(row: TypeRow, version: TypeVersionRow): TaskType {
  return {
    id: row.id,
    key: row.key,
    version: version.version,
    on: row.archivedAt === null,
    content: contentOf(version),
    changedBy: version.changedBy,
    changedAt: version.createdAt,
  };
}

/** The type with this id or starter key; else 404 `task_type.not_found`. */
export async function typeOf(
  context: Pick<TypeContext, "db" | "repository">,
  idOrKey: string,
): Promise<TaskType> {
  const found = (await typesOf(context)).find(({ id, key }) => id === idOrKey || key === idOrKey);
  if (found === undefined) throw new AppError(TASK_ERRORS.typeNotFound);
  return found;
}

/** One version of a type, such as the one a task was taken with. */
export async function typeVersion(
  repository: ScopedRepository,
  typeId: string,
  version: number,
): Promise<TypeVersionRow> {
  const [row] = await repository.select(taskTypeVersions, {
    where: and(eq(taskTypeVersions.typeId, typeId), eq(taskTypeVersions.version, version)),
    limit: 1,
  });
  if (row === undefined) throw new AppError(TASK_ERRORS.typeNotFound);
  return row;
}

function assertNameFree(types: readonly TaskType[], name: string, except: string | null) {
  const wanted = name.toLowerCase();
  if (types.some(({ id, content }) => id !== except && content.name.toLowerCase() === wanted))
    throw new AppError(TASK_ERRORS.typeNameTaken);
}

export async function createType(
  context: TypeContext,
  content: TaskTypeContent,
): Promise<TaskType> {
  const { db, repository, actor } = context;
  const types = await typesOf(context);
  if (types.length >= TASK_TYPES_MAX) throw new AppError(TASK_ERRORS.tooManyTypes);
  assertNameFree(types, content.name, null);
  const { id, type, version } = newType(repository, null, content, actor);
  await db.batch([type, version]);
  return await typeOf(context, id);
}

export interface TypeChange {
  /** The version the change was made from. */
  readonly version: number;
  readonly on?: boolean | undefined;
  readonly content: { readonly [Key in keyof TaskTypeContent]?: TaskTypeContent[Key] | undefined };
}

/** Open tasks nobody has worked on follow their type to its new version. */
function followers(
  { repository }: TypeContext,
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
  const priority = priorityRank(after.priority);
  return [
    // A task that names tools of its own beside its type's keeps its list.
    repository.update(
      tasks,
      { tools: after.tools },
      and(untouched, eq(tasks.tools, before.content.tools)),
    ),
    repository.update(
      tasks,
      {
        priority,
        wakeAt:
          after.priority === "low"
            ? increment(tasks.createdAt, TASK_LOW_RAISE_DAYS * MS_PER_DAY)
            : null,
      },
      and(untouched, eq(tasks.priorityChosen, false)),
    ),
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

/** Saves a change as the type's next version, or switches it on or off. */
export async function changeType(
  context: TypeContext,
  id: string,
  change: TypeChange,
): Promise<TaskType> {
  const { db, repository, actor, now } = context;
  const types = await typesOf(context);
  const before = types.find((type) => type.id === id);
  if (before === undefined) throw new AppError(TASK_ERRORS.typeNotFound);
  if (before.version !== change.version) throw new AppError(TASK_ERRORS.typeChanged);
  const given = Object.entries<unknown>(change.content).filter(([, value]) => value !== undefined);
  const content = parseWith(
    taskTypeContentSchema,
    { ...before.content, ...Object.fromEntries(given) },
    { source: "task type" },
  );
  assertNameFree(types, content.name, id);
  assertFieldsKept(before.key, content);
  const changed = JSON.stringify(content) !== JSON.stringify(before.content);
  const version = changed ? before.version + 1 : before.version;
  const on = change.on ?? before.on;
  const queries: ScopedQuery<unknown>[] = [
    repository.update(
      taskTypes,
      { version, ...(on === before.on ? {} : { archivedAt: on ? null : now() }) },
      eq(taskTypes.id, id),
    ),
  ];
  if (changed)
    queries.push(
      // Two changes at once make the same version, and the second is refused whole.
      repository.insert(taskTypeVersions, { typeId: id, version, ...content, changedBy: actor }),
      ...followers(context, before, content, version),
    );
  try {
    await db.batch(queries);
  } catch (error) {
    throw isConflict(error) ? new AppError(TASK_ERRORS.typeChanged, { cause: error }) : error;
  }
  return await typeOf(context, id);
}
