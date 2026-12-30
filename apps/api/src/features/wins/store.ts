/**
 * Wins in the database (CR-255): what came of outreach, one row per person
 * (or company), goal and win. Recording one again brings back a row that
 * was lost or taken back. When a win is recorded, an agent is asked to look
 * later whether the goal's other wins have come true too (`checks.ts`).
 */
import { AppError } from "@ce/core/errors";
import { checkable, type Goal, type GoalWin } from "@ce/core/goals";
import { newId } from "@ce/core/ids";
import type { WinStatus } from "@ce/core/kinds";
import { and, companies, contacts, eq, wins, type Row, type ScopedRepository } from "@ce/db";
import { GOAL_ERRORS, findGoal } from "../goals/index.ts";
import type { TaskContext } from "../tasks/context.ts";
import { scheduleCheck, stopCheck } from "./checks.ts";
import { creditFor } from "./credit.ts";
import { WIN_ERRORS } from "./errors.ts";

export type WinRow = Row<typeof wins>;

export interface NewWin {
  readonly companyId?: string | undefined;
  readonly contactId?: string | undefined;
  readonly goal: string;
  readonly win: string;
  /** False: not true yet, so an agent looks for it. */
  readonly happened: boolean;
  readonly link?: string | null | undefined;
  readonly note?: string | null | undefined;
}

interface Subject {
  readonly companyId: string;
  readonly contactId: string | null;
}

async function subjectOf(repository: ScopedRepository, input: NewWin): Promise<Subject> {
  const unknown = () => new AppError(WIN_ERRORS.subjectUnknown);
  if (input.contactId !== undefined) {
    const [contact] = await repository.select(contacts, {
      where: eq(contacts.id, input.contactId),
      limit: 1,
    });
    if (contact === undefined) throw unknown();
    if (input.companyId !== undefined && input.companyId !== contact.companyId) throw unknown();
    return { companyId: contact.companyId, contactId: contact.id };
  }
  const [company] = await repository.select(companies, {
    where: eq(companies.id, input.companyId ?? ""),
    limit: 1,
  });
  if (company === undefined) throw unknown();
  return { companyId: company.id, contactId: null };
}

export async function winById(repository: ScopedRepository, id: string): Promise<WinRow> {
  const [row] = await repository.select(wins, { where: eq(wins.id, id), limit: 1 });
  if (row === undefined) throw new AppError(WIN_ERRORS.notFound);
  return row;
}

const ofSubject = ({ companyId, contactId }: Subject, goal: string, win: string) =>
  and(eq(wins.subjectId, contactId ?? companyId), eq(wins.goal, goal), eq(wins.win, win));

interface Written {
  readonly status: Extract<WinStatus, "waiting" | "won">;
  readonly link?: string | null | undefined;
  readonly note?: string | null | undefined;
  readonly by: string;
}

/** Writes the win for the person; one that is there is changed, with what was not given kept. */
async function write(
  { repository, runtime }: TaskContext,
  subject: Subject,
  goal: Goal,
  win: GoalWin,
  { status, link, note, by }: Written,
): Promise<WinRow> {
  const where = ofSubject(subject, goal.key, win.key);
  const [before] = await repository.select(wins, { where, limit: 1 });
  const stays = before?.status === status;
  const fields = {
    goalName: goal.name,
    winName: win.name,
    status,
    link: link === undefined ? (before?.link ?? null) : link,
    note: note === undefined ? (before?.note ?? null) : note,
    ...(await creditFor(repository, subject)),
    wonAt: status === "waiting" ? null : stays ? before.wonAt : runtime.now(),
    checks: 0,
    recordedBy: by,
  };
  const update = () => repository.update(wins, fields, where);
  let [row] = before === undefined ? [] : await update();
  if (row === undefined) {
    [row] = await repository.insert(
      wins,
      {
        id: newId("win"),
        subjectId: subject.contactId ?? subject.companyId,
        ...subject,
        goal: goal.key,
        win: win.key,
        ...fields,
        checkedAt: null,
        nextCheckAt: null,
        taskId: null,
      },
      { ignoreConflicts: true },
    );
    // Someone recorded the same at the same moment: this one is the newer.
    row ??= (await update())[0];
  }
  if (row === undefined) throw new AppError(WIN_ERRORS.notFound);
  return row;
}

/** The goal's other wins that an agent can look for and nobody has recorded, from now on waited for. */
async function waitForOthers(
  context: TaskContext,
  subject: Subject,
  goal: Goal,
  recorded: string,
  by: string,
): Promise<void> {
  for (const win of goal.wins.filter((each) => each.key !== recorded && checkable(each))) {
    const [there] = await context.repository.select(wins, {
      where: ofSubject(subject, goal.key, win.key),
      limit: 1,
    });
    if (there !== undefined) continue;
    const row = await write(context, subject, goal, win, { status: "waiting", by });
    await scheduleCheck(context, row, win);
  }
}

export async function recordWin(context: TaskContext, by: string, input: NewWin): Promise<WinRow> {
  const { repository } = context;
  const goal = await findGoal(repository, input.goal);
  if (goal === null) throw new AppError(GOAL_ERRORS.notFound);
  const win = goal.wins.find(({ key }) => key === input.win);
  if (win === undefined)
    throw new AppError(WIN_ERRORS.unknown, {
      details: { goal: goal.key, wins: goal.wins.map(({ key }) => key) },
    });
  if (!input.happened && !checkable(win)) throw new AppError(WIN_ERRORS.notCheckable);
  const subject = await subjectOf(repository, input);
  const { link, note } = input;
  const status = input.happened ? "won" : "waiting";
  const row = await write(context, subject, goal, win, { status, link, note, by });
  await stopCheck(context, row);
  await scheduleCheck(context, row, win);
  if (input.happened) await waitForOthers(context, subject, goal, win.key, by);
  return await winById(repository, row.id);
}

/** Takes a win back: it was recorded by mistake, or is no longer waited for. */
export async function undoWin(context: TaskContext, by: string, id: string): Promise<WinRow> {
  const { repository } = context;
  const row = await winById(repository, id);
  if (row.status === "undone") return row;
  await stopCheck(context, row);
  await repository.update(wins, { status: "undone", wonAt: null, recordedBy: by }, eq(wins.id, id));
  return await winById(repository, id);
}
