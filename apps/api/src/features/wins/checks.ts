/**
 * An agent looks whether a win is true (CR-255). Each look is a task that
 * may start on its day, so nothing polls: when it ends, the win is kept as
 * won, or the next look is planned.
 *
 * - Waiting: looked at every `checkEveryDays` of the goal's win, at most
 *   WIN_CHECKS_MAX times; then it stays waiting and nobody looks.
 * - Won: looked at again after WIN_RECHECK_DAYS, since a link can go. Only
 *   WIN_LOST_AFTER_CHECKS looks in a row that do not see it make it lost.
 *
 * The task is about the company, not the person: they may get no more mail
 * and still have the link up.
 */
import {
  TASK_LABEL_MAX_CHARACTERS,
  WIN_CHECKS_MAX,
  WIN_LOST_AFTER_CHECKS,
  WIN_RECHECK_DAYS,
} from "@ce/core/constants";
import { checkable, type GoalWin } from "@ce/core/goals";
import { CHECK_WIN, HOLDS, isReliable, SEEN_AT, type TaskAnswers } from "@ce/core/tasks";
import { MS_PER_DAY } from "@ce/core/time";
import { companies, contacts, eq, tasks, wins, type Row } from "@ce/db";
import { valuesOf } from "../attributes/values.ts";
import { valueText } from "../attributes/validate.ts";
import { findGoal } from "../goals/index.ts";
import type { TaskContext, TaskRow } from "../tasks/context.ts";
import { createTask } from "../tasks/create.ts";
import { cancelTasks } from "../tasks/replies/list.ts";
import { agentsDo } from "../tasks/replies/setting.ts";

type WinRow = Row<typeof wins>;

const PRODUCT = Object.freeze({ userId: "system", mailboxIds: [] });

/** Whom it is about and what is kept about them, such as the exact article address. */
async function aboutOf({ repository }: TaskContext, { companyId, contactId }: WinRow) {
  const [[company], [contact], ofCompany, ofContact] = await Promise.all([
    repository.select(companies, { where: eq(companies.id, companyId), limit: 1 }),
    contactId === null
      ? []
      : repository.select(contacts, { where: eq(contacts.id, contactId), limit: 1 }),
    valuesOf(repository, "company", [companyId]),
    contactId === null ? new Map<string, never>() : valuesOf(repository, "contact", [contactId]),
  ]);
  const kept = [...(ofCompany.get(companyId) ?? []), ...(ofContact.get(contactId ?? "") ?? [])];
  const site = company?.domain ?? "";
  const name = company?.name ?? site;
  return {
    name,
    lines: [
      `Company: ${name} (${site}).`,
      ...(contact === undefined ? [] : [`Person: ${contact.name}.`]),
      ...kept.flatMap(({ definition, value }) =>
        value === null ? [] : [`${definition.title}: ${valueText(value.value)}`],
      ),
    ],
  };
}

/** Plans the next look; none when the win cannot be checked or agents do not do this work. */
export async function scheduleCheck(
  context: TaskContext,
  row: WinRow,
  win: GoalWin,
  days?: number,
): Promise<void> {
  const { repository, runtime } = context;
  if (!checkable(win) || !(await agentsDo(repository, CHECK_WIN))) return;
  const after = days ?? (row.status === "won" ? WIN_RECHECK_DAYS : win.checkEveryDays);
  const nextCheckAt = runtime.now() + after * MS_PER_DAY;
  const about = await aboutOf(context, row);
  const { task } = await createTask(
    context,
    PRODUCT,
    {
      type: CHECK_WIN,
      title: `${win.name}: ${about.name}`.slice(0, TASK_LABEL_MAX_CHARACTERS),
      details: [
        `Is this true now: "${win.name}"?`,
        `How to look: ${win.check}`,
        ...about.lines,
        ...(row.link === null ? [] : [`Seen before at: ${row.link}`]),
      ].join("\n"),
      companyId: row.companyId,
      startsAt: nextCheckAt,
      // The look before it: an event that comes twice plans one look.
      cause: `${row.id}:${row.taskId ?? String(row.updatedAt)}`,
    },
    { by: "product" },
  );
  await repository.update(wins, { nextCheckAt, taskId: task.id }, eq(wins.id, row.id));
}

/** Nobody needs to look any more. */
export async function stopCheck(context: TaskContext, { id, taskId }: WinRow): Promise<void> {
  if (taskId === null) return;
  await context.repository.update(wins, { taskId: null, nextCheckAt: null }, eq(wins.id, id));
  await cancelTasks(context, eq(tasks.id, taskId), "not_needed");
}

const textIn = (answers: TaskAnswers, name: string): string | null => {
  const value = answers[name]?.value;
  return typeof value === "string" ? value : null;
};

/** What a look that ended changes on the win. */
function seen(row: WinRow, { answers }: TaskRow, now: number) {
  const holds = answers[HOLDS];
  if (isReliable(holds) && holds.value === true)
    return {
      status: "won" as const,
      wonAt: row.wonAt ?? now,
      link: textIn(answers, SEEN_AT) ?? holds.sourceUrl ?? row.link,
      note: textIn(answers, "note") ?? row.note,
      checks: 0,
    };
  const checks = row.checks + 1;
  const lost = row.status === "won" && checks >= WIN_LOST_AFTER_CHECKS;
  return { status: lost ? ("lost" as const) : row.status, checks };
}

/** Acts on a task that ended, when it was the look a win waits for. */
export async function checkEnded(context: TaskContext, task: TaskRow): Promise<void> {
  const { repository, runtime } = context;
  const [row] = await repository.select(wins, { where: eq(wins.taskId, task.id), limit: 1 });
  if (row === undefined) return;
  if (task.status === "cancelled") {
    await repository.update(wins, { taskId: null, nextCheckAt: null }, eq(wins.id, row.id));
    return;
  }
  const now = runtime.now();
  const next = { ...row, ...seen(row, task, now), checkedAt: now, nextCheckAt: null };
  const { status, wonAt, link, note, checks, checkedAt } = next;
  const goal = await findGoal(repository, row.goal);
  const win = goal?.wins.find(({ key }) => key === row.win);
  const done =
    win === undefined ||
    !checkable(win) ||
    status === "lost" ||
    (status === "waiting" && checks >= WIN_CHECKS_MAX);
  // Kept first, still under this task: should the plan fail, the event comes again and finds it.
  await repository.update(
    wins,
    {
      ...{ status, wonAt, link, note, checks, checkedAt },
      ...(done ? { nextCheckAt: null, taskId: null } : {}),
    },
    eq(wins.id, row.id),
  );
  if (!done) await scheduleCheck(context, next, win, checks > 0 ? win.checkEveryDays : undefined);
}
