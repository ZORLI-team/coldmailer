/**
 * A workspace's rules (CR-185): data it changes, not code. The ready-made
 * ones are written, switched off, the first time the rules are read. A
 * removed one keeps its row, so it does not come back and its runs keep
 * their meaning.
 */
import { TASK_RULES_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { newId } from "@ce/core/ids";
import {
  addedByProduct,
  STARTER_TASK_RULES,
  taskRuleContentSchema,
  taskRuleProblems,
  type TaskRuleContent,
} from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import {
  and,
  asc,
  countAll,
  desc,
  eq,
  gt,
  isNull,
  taskRuleRuns,
  taskRules,
  type Row,
} from "@ce/db";
import { isConflict } from "../change.ts";
import { MS_PER_DAY } from "../context.ts";
import { TASK_ERRORS } from "../errors.ts";
import { typesOf, type TaskType, type TypeContext } from "../types/store.ts";

export type RuleRow = Row<typeof taskRules>;
type Reading = Pick<TypeContext, "db" | "repository">;

const STARTER_AUTHOR = "system";

/** The ready-made rules the workspace never had, each step with its type there. */
async function addStarters({ db, repository }: Reading, have: ReadonlySet<string>): Promise<void> {
  const types = new Map((await typesOf({ db, repository })).map(({ key, id }) => [key, id]));
  for (const { key, content } of STARTER_TASK_RULES.filter((starter) => !have.has(starter.key))) {
    const steps = content.steps.flatMap(({ type, ...step }) => {
      const typeId = types.get(type);
      return typeId === undefined ? [] : [{ ...step, typeId }];
    });
    try {
      const rule = { id: newId("trl"), key, version: 1, on: false, changedBy: STARTER_AUTHOR };
      const filled = { start: content.start, content: { ...content, steps } };
      await db.batch([repository.insert(taskRules, { ...rule, ...filled })]);
    } catch (error) {
      // Another call wrote it at the same moment.
      if (!isConflict(error)) throw error;
    }
  }
}

/** Every rule of the workspace, switched off ones too, oldest first. */
export async function rulesOf(context: Reading): Promise<RuleRow[]> {
  const read = () =>
    context.repository.select(taskRules, {
      orderBy: [asc(taskRules.createdAt), asc(taskRules.id)],
    });
  let rows = await read();
  const have = new Set(rows.map(({ key }) => key));
  if (!STARTER_TASK_RULES.every(({ key }) => have.has(key))) {
    await addStarters(context, have);
    rows = await read();
  }
  return rows.filter(({ removedAt }) => removedAt === null);
}

/** Refuses what cannot run, naming every problem at once. */
function assertRuns(content: TaskRuleContent, types: readonly TaskType[]): void {
  const issues = [
    ...taskRuleProblems(content),
    ...content.steps.flatMap(({ typeId }, at) => {
      const type = types.find(({ id }) => id === typeId);
      const field = `steps[${String(at)}].typeId`;
      if (type === undefined) return [`${field}: there is no such task type`];
      return addedByProduct(type.key)
        ? [`${field}: these tasks come with a reply by themselves; choose another type`]
        : [];
    }),
  ];
  if (issues.length > 0) throw new AppError(TASK_ERRORS.ruleInvalid, { details: { issues } });
}

export async function createRule(
  context: TypeContext,
  content: TaskRuleContent,
  on: boolean,
): Promise<RuleRow> {
  const rules = await rulesOf(context);
  if (rules.length >= TASK_RULES_MAX) throw new AppError(TASK_ERRORS.tooManyRules);
  assertRuns(content, await typesOf(context));
  const id = newId("trl");
  await context.repository.insert(taskRules, {
    ...{ id, key: id, version: 1, on, content },
    start: content.start,
    changedBy: context.actor,
  });
  return await ruleOf(context, id);
}

async function ruleOf({ repository }: Pick<Reading, "repository">, id: string): Promise<RuleRow> {
  const [rule] = await repository.select(taskRules, {
    where: and(eq(taskRules.id, id), isNull(taskRules.removedAt)),
    limit: 1,
  });
  if (rule === undefined) throw new AppError(TASK_ERRORS.ruleNotFound);
  return rule;
}

export interface RuleChange {
  /** The version the change was made from. */
  readonly version: number;
  readonly on?: boolean | undefined;
  readonly remove?: boolean | undefined;
  readonly content: { readonly [Key in keyof TaskRuleContent]?: TaskRuleContent[Key] | undefined };
}

/** Saves a change, switches the rule on or off, or removes it; tasks it added stay. */
export async function changeRule(
  context: TypeContext,
  id: string,
  change: RuleChange,
): Promise<RuleRow> {
  const { repository, actor, now } = context;
  const before = await ruleOf(context, id);
  if (before.version !== change.version) throw new AppError(TASK_ERRORS.ruleChanged);
  const given = Object.entries<unknown>(change.content).filter(([, value]) => value !== undefined);
  const content = parseWith(
    taskRuleContentSchema,
    { ...before.content, ...Object.fromEntries(given) },
    { source: "task rule" },
  );
  const on = change.on ?? before.on;
  // One that is switched off may stay unfinished, as after its type was removed.
  if (given.length > 0 || on) assertRuns(content, await typesOf(context));
  const next = {
    ...{ content, on, start: content.start, version: before.version + 1, changedBy: actor },
    ...(change.remove === true ? { on: false, removedAt: now() } : {}),
  };
  const saved = await repository.update(
    taskRules,
    next,
    and(eq(taskRules.id, id), eq(taskRules.version, before.version)),
  );
  if (saved.length === 0) throw new AppError(TASK_ERRORS.ruleChanged);
  return { ...before, ...next };
}

export interface RuleActivity {
  /** Runs that added tasks in the last 24 hours, as its daily limit counts them. */
  readonly today: number;
  /** The last thing that started it, and what came of it. */
  readonly last: Row<typeof taskRuleRuns> | null;
}

/** Whether a run counts towards the rule's daily limit at `now`. */
export const countedRuns = (ruleId: string, now: number) =>
  and(
    eq(taskRuleRuns.ruleId, ruleId),
    eq(taskRuleRuns.outcome, "added"),
    gt(taskRuleRuns.createdAt, now - MS_PER_DAY),
  );

export async function activityOf(
  { repository, now }: Pick<TypeContext, "repository" | "now">,
  ruleId: string,
): Promise<RuleActivity> {
  const [[counted], [last]] = await Promise.all([
    repository.aggregate(
      taskRuleRuns,
      { count: countAll },
      { where: countedRuns(ruleId, now()), groupBy: [taskRuleRuns.workspaceId] },
    ),
    repository.select(taskRuleRuns, {
      where: eq(taskRuleRuns.ruleId, ruleId),
      orderBy: [desc(taskRuleRuns.createdAt)],
      limit: 1,
    }),
  ]);
  return { today: counted?.count ?? 0, last: last ?? null };
}
