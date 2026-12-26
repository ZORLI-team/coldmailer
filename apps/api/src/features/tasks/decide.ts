/**
 * What a person does with a task (CR-185): approve the result, ask for
 * changes, reject it, answer what an agent asked, try again, do it
 * themselves, take it back from an agent, cancel or reopen it, and change
 * what it says or how urgent it is. Each names the version the person saw,
 * so a decision never lands on something they did not see.
 */
import { AppError } from "@ce/core/errors";
import {
  isUnfinished,
  priorityRank,
  type TaskAnswerInput,
  type TaskBlockReason,
  type TaskPriority,
  type TaskStatus,
} from "@ce/core/tasks";
import type { ScopedQuery } from "@ce/db";
import {
  commitChange,
  findTask,
  isConflict,
  type HistoryLine,
  type TaskChanges,
  type TaskEventName,
} from "./change.ts";
import type { TaskContext, TaskRow, TaskViewer } from "./context.ts";
import { TASK_ERRORS } from "./errors.ts";
import { acceptSuggestion, alwaysDo, type Rights } from "./improve/accept.ts";
import { dueOrderOf, ended, opened, raiseAt, ready, waitsForPerson } from "./states.ts";
import { typeVersion } from "./types/store.ts";
import { answersWith, formOf, neededIn } from "./work/brief.ts";
import { checkAnswers, missingFields } from "./work/check.ts";
import { forgetSkips } from "./work/standing.ts";

export const TASK_ACTIONS = Object.freeze([
  "approve",
  "ask_changes",
  "reject",
  "try_again",
  "do_it_myself",
  "take_back",
  "accept",
  "cancel",
  "reopen",
] as const);
export type TaskAction = (typeof TASK_ACTIONS)[number];

export interface Decision {
  readonly action: TaskAction;
  /** The version of the task the person saw. */
  readonly version: number;
  readonly note?: string | undefined;
  /** Whether the note holds for every task of the type from now on. */
  readonly always?: boolean | undefined;
}

interface Rule {
  /** The states it can be done in. */
  readonly from: readonly TaskStatus[];
  /** Only while it is blocked for this. */
  readonly reason?: TaskBlockReason;
  readonly noteRequired?: boolean;
  readonly kind: HistoryLine["kind"];
  readonly event?: TaskEventName;
  changes(task: TaskRow, now: number, userId: string, note: string | null): TaskChanges;
  queries?(context: TaskContext, task: TaskRow): ScopedQuery<unknown>[];
}

// What went wrong before no longer counts.
const FRESH = { failures: 0, tries: 0, waits: 0 } as const;

const RULES: Readonly<Record<TaskAction, Rule>> = {
  approve: {
    from: ["review"],
    kind: "approved",
    event: { type: "task.finished" },
    changes: (_task, now) => ended("done", now),
  },
  ask_changes: {
    from: ["review"],
    noteRequired: true,
    kind: "changes_asked",
    changes: (task, _now, _userId, note) => ({ ...opened(task), ...FRESH, personNote: note }),
  },
  reject: {
    from: ["review"],
    noteRequired: true,
    kind: "rejected",
    event: { type: "task.failed" },
    changes: (_task, now, _userId, note) => ({ ...ended("failed", now), personNote: note }),
  },
  try_again: {
    from: ["blocked"],
    kind: "reopened",
    changes: (task, _now, _userId, note) => ({
      ...opened(task),
      ...FRESH,
      askFirst: false,
      personNote: note ?? task.personNote,
    }),
    queries: (context, task) => [forgetSkips(context, task.id)],
  },
  do_it_myself: {
    from: ["open", "taken", "blocked"],
    kind: "taken_over",
    changes: (_task, _now, userId) => ({
      ...waitsForPerson("person"),
      personId: userId,
      lastAgentId: null,
    }),
  },
  take_back: {
    from: ["taken"],
    kind: "taken_back",
    changes: (task, _now, _userId, note) => ({
      ...opened(task),
      personNote: note ?? task.personNote,
    }),
  },
  accept: {
    from: ["blocked"],
    reason: "suggested",
    kind: "accepted",
    changes: (task, _now, _userId, note) => ({
      ...ready({ ...task, askFirst: false }),
      askFirst: false,
      personNote: note ?? task.personNote,
    }),
  },
  cancel: {
    from: ["open", "taken", "blocked", "review"],
    kind: "cancelled",
    event: { type: "task.cancelled" },
    changes: (_task, now) => ended("cancelled", now),
  },
  reopen: {
    from: ["done", "failed", "cancelled"],
    kind: "reopened",
    changes: (task, _now, _userId, note) => ({
      ...ready({ ...task, askFirst: false }),
      ...FRESH,
      finishedAt: null,
      askFirst: false,
      personNote: note,
    }),
    queries: (context, task) => [forgetSkips(context, task.id)],
  },
};

/** The task as the person saw it: 404 when it is not theirs to see, 409 when it changed since. */
async function asSeen(
  context: TaskContext,
  viewer: TaskViewer,
  id: string,
  version: number,
): Promise<TaskRow> {
  const task = await findTask(context, id, viewer);
  if (task === null) throw new AppError(TASK_ERRORS.notFound);
  if (task.version !== version) throw new AppError(TASK_ERRORS.changed);
  return task;
}

/**
 * Commits a person's change; one that came between is `task.changed`, the
 * same work open elsewhere `task.same_work`, and a type that a decision
 * changes at the same moment as someone else `task_type.changed`.
 */
async function commitSeen(
  context: TaskContext,
  viewer: TaskViewer,
  task: TaskRow,
  ...change: [TaskChanges, HistoryLine, NonNullable<Parameters<typeof commitChange>[4]>]
): Promise<TaskRow> {
  try {
    return await commitChange(context, task, ...change);
  } catch (error) {
    if (!isConflict(error)) throw error;
    const now = await findTask(context, task.id, viewer);
    const [, { kind }] = change;
    const elsewhere = kind === "reopened" ? TASK_ERRORS.sameWork : TASK_ERRORS.typeChanged;
    throw new AppError(now?.version === task.version ? elsewhere : TASK_ERRORS.changed, {
      cause: error,
    });
  }
}

export async function decideTask(
  context: TaskContext,
  viewer: TaskViewer,
  rights: Rights,
  id: string,
  { action, version, note, always = false }: Decision,
): Promise<TaskRow> {
  const rule = RULES[action];
  const said = note?.trim() ?? "";
  if (rule.noteRequired === true && said === "") throw new AppError(TASK_ERRORS.noteRequired);
  const task = await asSeen(context, viewer, id, version);
  const fits = rule.reason === undefined || rule.reason === task.blockedReason;
  if (!fits || !rule.from.includes(task.status))
    throw new AppError(TASK_ERRORS.wrongState, { details: { status: task.status, action } });
  const { userId } = viewer;
  const text = said === "" ? null : said;
  const toType =
    action === "approve"
      ? await acceptSuggestion(context, viewer, rights, task, task.answers)
      : always && text !== null && rule.noteRequired === true && task.aboutTypeId === null
        ? await alwaysDo(context, viewer, rights, task, text)
        : [];
  return await commitSeen(
    context,
    viewer,
    task,
    rule.changes(task, context.runtime.now(), userId, text),
    { kind: rule.kind, userId, note: text },
    {
      ...(rule.event === undefined ? {} : { event: rule.event }),
      queries: [...(rule.queries?.(context, task) ?? []), ...toType],
    },
  );
}

/** A person's own result: its form is checked, not its sources, and it needs no approval. */
export async function finishByPerson(
  context: TaskContext,
  viewer: TaskViewer,
  rights: Rights,
  id: string,
  input: { version: number; fields: readonly TaskAnswerInput[]; note?: string | undefined },
): Promise<TaskRow> {
  const task = await asSeen(context, viewer, id, input.version);
  if (!isUnfinished(task.status))
    throw new AppError(TASK_ERRORS.wrongState, { details: { status: task.status } });
  const form = formOf(task, await typeVersion(context.repository, task.typeId, task.typeVersion));
  const checked = await checkAnswers(form, input.fields, null);
  const answers = answersWith(task, checked.accepted);
  const problems = [
    ...checked.problems,
    ...missingFields(neededIn(task, form, answers), answers, checked.problems),
  ];
  if (problems.length > 0)
    throw new AppError(TASK_ERRORS.resultNeedsFixing, {
      details: { issues: problems.map(({ name, expected }) => `${name}: ${expected}`) },
    });
  const queries = await acceptSuggestion(context, viewer, rights, task, answers);
  const line = {
    kind: "finished" as const,
    userId: viewer.userId,
    note: input.note ?? null,
    answers,
  };
  return await commitSeen(
    context,
    viewer,
    task,
    { ...ended("done", context.runtime.now()), answers, lastAgentId: null },
    line,
    { event: { type: "task.finished" }, queries },
  );
}

export interface TaskEdit {
  readonly version: number;
  readonly title?: string | undefined;
  readonly details?: string | undefined;
  readonly priority?: TaskPriority | undefined;
  /** Null takes the due time away. */
  readonly dueAt?: number | null | undefined;
}

/** Changes what an unfinished task says, or its place in the order. */
export async function editTask(
  context: TaskContext,
  viewer: TaskViewer,
  id: string,
  edit: TaskEdit,
): Promise<TaskRow> {
  const task = await asSeen(context, viewer, id, edit.version);
  if (!isUnfinished(task.status))
    throw new AppError(TASK_ERRORS.wrongState, { details: { status: task.status } });
  const { title, details, priority, dueAt } = edit;
  const changes: TaskChanges = {
    ...(title === undefined ? {} : { title }),
    ...(details === undefined ? {} : { details }),
    ...(dueAt === undefined ? {} : { dueAt, dueOrder: dueOrderOf(dueAt) }),
    ...(priority === undefined ? {} : { priority: priorityRank(priority), priorityChosen: true }),
  };
  const wakes = task.status === "open" ? { wakeAt: raiseAt({ ...task, ...changes }) } : {};
  return await commitSeen(
    context,
    viewer,
    task,
    { ...changes, ...wakes },
    {
      kind: "changed",
      userId: viewer.userId,
      data: { fields: Object.keys(changes).filter((name) => name !== "dueOrder") },
    },
    {},
  );
}
