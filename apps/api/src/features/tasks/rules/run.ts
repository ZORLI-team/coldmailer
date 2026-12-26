/**
 * Running a rule (CR-185). Its run is written before its tasks, in one
 * statement that also counts the day's runs, so the same thing starts a rule
 * once and its daily limit holds however many events arrive at once. The
 * tasks are then added one by one; if that stops halfway, the event comes
 * again and adds the rest, as each task has a key of its own.
 */
import { TASK_LABEL_MAX_CHARACTERS, TASK_WAITS_FOR_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import {
  fillRuleSlots,
  UNFINISHED_TASK_STATUSES,
  type ReplyLabel,
  type TaskRuleSlot,
  type TaskRuleStart,
} from "@ce/core/tasks";
import { MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE } from "@ce/core/time";
import {
  and,
  companies,
  contacts,
  eq,
  inArray,
  inJsonList,
  isNull,
  lessThan,
  or,
  taskRuleRuns,
  taskRules,
  tasks,
  type Row,
} from "@ce/db";
import { isConflict } from "../change.ts";
import { type TaskContext } from "../context.ts";
import { createTask } from "../create.ts";
import type { WaitsFor } from "../links.ts";
import { typesOf } from "../types/store.ts";
import { countedRuns, rulesOf, type RuleRow } from "./store.ts";

type RunRow = Row<typeof taskRuleRuns>;

/** Something that happened, as the rules look at it. */
export interface Trigger {
  readonly start: TaskRuleStart;
  /** What happened, by its own id: it starts a rule once. */
  readonly cause: string;
  readonly companyId: string | null;
  readonly contactId: string | null;
  readonly conversation: {
    readonly threadId: Id<"thr">;
    readonly mailboxId: Id<"mbx">;
    readonly messageId: Id<"msg">;
  } | null;
  readonly personaId: string | null;
  readonly campaignId: string | null;
  readonly label: ReplyLabel | null;
  readonly wantsToSee: boolean;
  /** A day to name, such as the meeting's. */
  readonly date: string | null;
}

/** Who adds these tasks. */
const PRODUCT = "system";

const MISSING: Readonly<Record<TaskRuleSlot, string>> = {
  person: "the prospect",
  company: "their company",
  label: "a reply",
  date: "a day not known yet",
};

/** An empty list of choices fits everything. */
const among = (choices: readonly string[], value: string | null) =>
  choices.length === 0 || (value !== null && choices.includes(value));

function matches({ content }: RuleRow, trigger: Trigger): boolean {
  return (
    among(content.labels, trigger.label) &&
    (!content.wantsToSee || trigger.wantsToSee) &&
    among(content.personaIds, trigger.personaId) &&
    among(content.campaignIds, trigger.campaignId)
  );
}

async function runOf(
  { repository }: Pick<TaskContext, "repository">,
  rule: RuleRow,
  cause: string,
): Promise<RunRow | null> {
  const [run] = await repository.select(taskRuleRuns, {
    where: and(eq(taskRuleRuns.ruleId, rule.id), eq(taskRuleRuns.cause, cause)),
    limit: 1,
  });
  return run ?? null;
}

type Decided = Pick<RunRow, "outcome" | "taskIds">;

/** Why the rule adds nothing now; null when it may, as far as its types and its open tasks say. */
async function heldBack(
  { runtime, repository }: TaskContext,
  { id, content }: RuleRow,
  { companyId, contactId, conversation }: Trigger,
): Promise<Decided | null> {
  const types = await typesOf({ db: runtime.db, repository });
  const on = new Set(types.filter((type) => type.on).map((type) => type.id));
  if (!content.steps.every(({ typeId }) => on.has(typeId)))
    return { outcome: "type_off", taskIds: [] };
  const about =
    companyId !== null
      ? eq(tasks.companyId, companyId)
      : contactId !== null
        ? eq(tasks.contactId, contactId)
        : conversation !== null
          ? eq(tasks.threadId, conversation.threadId)
          : null;
  if (about === null) return null;
  const open = await repository.select(tasks, {
    where: and(eq(tasks.ruleId, id), about, inArray(tasks.status, [...UNFINISHED_TASK_STATUSES])),
  });
  return open.length === 0
    ? null
    : { outcome: "already_open", taskIds: open.map((task) => task.id) };
}

/** Writes the run, as held back when it is over its daily limit; the same cause writes one. */
async function reserve(
  context: TaskContext,
  rule: RuleRow,
  trigger: Trigger,
): Promise<RunRow | null> {
  const { repository, runtime } = context;
  const { cause, companyId, contactId } = trigger;
  const run = { ruleId: rule.id, cause, companyId, contactId };
  const held = await heldBack(context, rule, trigger);
  // Through a batch, whose conflict is told apart from other failures.
  const write = async (row: Decided) => {
    await runtime.db.batch([repository.insert(taskRuleRuns, { ...run, ...row })]);
  };
  try {
    if (held !== null) await write(held);
    else {
      const today = repository.count(taskRuleRuns, countedRuns(rule.id, runtime.now()));
      const [written] = await runtime.db.batch([
        repository.insertFrom(
          taskRuleRuns,
          taskRules,
          { ...run, outcome: "added" },
          and(eq(taskRules.id, rule.id), lessThan(today, rule.content.perDay)),
        ),
      ]);
      if (written.length === 0) await write({ outcome: "daily_limit", taskIds: [] });
    }
  } catch (error) {
    // The same event is handled twice at once; what the first one wrote counts.
    if (!isConflict(error)) throw error;
  }
  return await runOf(context, rule, cause);
}

type Words = Readonly<Record<TaskRuleSlot, string | null>>;

async function wordsOf({ repository }: TaskContext, trigger: Trigger): Promise<Words> {
  const { contactId, companyId, label, date } = trigger;
  const [person] =
    contactId === null
      ? []
      : await repository.select(contacts, { where: eq(contacts.id, contactId), limit: 1 });
  const [company] =
    companyId === null
      ? []
      : await repository.select(companies, { where: eq(companies.id, companyId), limit: 1 });
  return {
    person: person?.name ?? null,
    company: company?.name ?? company?.domain ?? null,
    label,
    date,
  };
}

/** Adds the rule's tasks in order, each with the ones before it that it waits for. */
async function addTasks(context: TaskContext, rule: RuleRow, trigger: Trigger): Promise<string[]> {
  const { companyId, contactId, conversation, cause } = trigger;
  const { steps, askFirst, waitDays } = rule.content;
  const words = await wordsOf(context, trigger);
  const later = trigger.start === "no_answer";
  const added: string[] = [];
  for (const [at, step] of steps.entries()) {
    const before = step.after.flatMap((each) => added[each] ?? []);
    const first = before.length === 0;
    const { task } = await createTask(
      context,
      {
        userId: PRODUCT,
        mailboxIds: conversation === null ? [] : [conversation.mailboxId],
      },
      {
        type: step.typeId,
        title: fillRuleSlots(step.title, words, MISSING).slice(0, TASK_LABEL_MAX_CHARACTERS),
        details: fillRuleSlots(step.details, words, MISSING),
        companyId: companyId ?? undefined,
        contactId: contactId ?? undefined,
        threadId: conversation?.threadId,
        messageId: conversation?.messageId,
        cause: `${rule.id}:${cause}:${String(at)}`,
        forProspect: step.forProspect,
        ruleId: rule.id,
        assigneeId: step.userId ?? undefined,
        // Saying no to the first step ends the ones that wait for it.
        suggest: askFirst && first,
        startsAt: later && first ? context.runtime.now() + waitDays * MS_PER_DAY : undefined,
        waitsFor: first ? undefined : { taskIds: before, ifItFails: "cancel" },
      },
      { by: "rule" },
    );
    added.push(task.id);
  }
  return added;
}

/** A rule that fits this trigger, with the tasks it added, or has open for the same company. */
export interface Ran {
  readonly rule: RuleRow;
  readonly taskIds: readonly string[];
}

async function runOne(context: TaskContext, rule: RuleRow, trigger: Trigger): Promise<Ran> {
  const { repository, logger } = context;
  const { cause } = trigger;
  const run = (await runOf(context, rule, cause)) ?? (await reserve(context, rule, trigger));
  if (run === null || run.taskIds !== null) return { rule, taskIds: run?.taskIds ?? [] };
  const taskIds = await addTasks(context, rule, trigger);
  await repository.update(
    taskRuleRuns,
    { taskIds },
    and(eq(taskRuleRuns.ruleId, rule.id), eq(taskRuleRuns.cause, cause)),
  );
  logger.info("task rule ran", { ruleId: rule.id, tasks: taskIds.length });
  return { rule, taskIds };
}

/** Runs every rule that is on and fits, oldest first; safe to call again for the same trigger. */
export async function runRules(context: TaskContext, trigger: Trigger): Promise<Ran[]> {
  const { runtime, repository } = context;
  const rules = await rulesOf({ db: runtime.db, repository });
  const ran: Ran[] = [];
  for (const rule of rules) {
    if (!rule.on || rule.start !== trigger.start || !matches(rule, trigger)) continue;
    ran.push(await runOne(context, rule, trigger));
  }
  return ran;
}

/**
 * What the answer to a reply in `mailboxId` waits for, by the rules that say
 * it does; undefined for nothing. A rule may have its task open for the same
 * company from another mailbox: the answer may not use that one's mail, so it
 * does not wait for it (CR-221).
 */
export async function answerWaitsFor(
  { repository }: Pick<TaskContext, "repository">,
  ran: readonly Ran[],
  mailboxId: string,
): Promise<WaitsFor | undefined> {
  const holding = ran.filter(({ rule }) => rule.content.answerWaitsHours !== null);
  const wanted = holding.flatMap((each) => each.taskIds);
  if (wanted.length === 0) return undefined;
  const usable = await repository.select(tasks, {
    where: and(
      inJsonList(tasks.id, wanted),
      or(isNull(tasks.mailboxId), eq(tasks.mailboxId, mailboxId)),
    ),
  });
  const ids = new Set(usable.map(({ id }) => id));
  const taskIds = wanted.filter((id) => ids.has(id)).slice(0, TASK_WAITS_FOR_MAX);
  if (taskIds.length === 0) return undefined;
  const hours = Math.max(...holding.map(({ rule }) => rule.content.answerWaitsHours ?? 0));
  return {
    taskIds,
    // The prospect gets an answer either way.
    ifItFails: "go_on",
    goOnAfterMinutes: (hours * MS_PER_HOUR) / MS_PER_MINUTE,
  };
}
