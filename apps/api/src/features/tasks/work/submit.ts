/**
 * Taking in an agent's result (CR-185): every field is checked, those that
 * pass are saved at once, and the task ends when the agent says it is
 * finished and nothing is missing. A result counts once. After
 * TASK_RESULT_TRIES_MAX results with a wrong field, a field that is not
 * required is recorded as not found, and a required one goes to a person.
 */
import { TASK_RESULT_TRIES_MAX } from "@ce/core/constants";
import type {
  TaskAnswer,
  TaskAnswerInput,
  TaskAnswers,
  TaskField,
  TaskFieldProblem,
} from "@ce/core/tasks";
import { commitChange, findTask, retrying, type TaskChanges } from "../change.ts";
import type { AgentRow, TaskRow, TaskViewer } from "../context.ts";
import type { WorkContext } from "../replies/material.ts";
import { handedIn, held, waitsForPerson } from "../states.ts";
import { typeVersion } from "../types/store.ts";
import { clearFailures, countFailure, pauseIfFailing } from "./agents.ts";
import { withFindingsRead } from "../research/findings.ts";
import { answer, type TaskOutcome } from "./answer.ts";
import { answersWith, formOf, neededIn } from "./brief.ts";
import { checkAnswers, missingFields, type Checked } from "./check.ts";
import type { PageLooker } from "./pages.ts";
import { personDecides, productProblems } from "./product.ts";
import { notYours, standingOf } from "./standing.ts";

export interface ResultInput {
  readonly taskId: string;
  readonly attempt: number;
  readonly fields: readonly TaskAnswerInput[];
  /** What the next agent should know if this one stops. */
  readonly note?: string | undefined;
  /** Whether this is the whole result; false saves a part. */
  readonly finish: boolean;
}

interface Submission extends Omit<ResultInput, "fields"> {
  readonly form: readonly TaskField[];
  readonly checked: Checked;
}

const NOT_FOUND: TaskAnswer = { value: null, sourceUrl: null, quote: null, checked: null };

const PLAIN: Readonly<Record<TaskFieldProblem["code"], string>> = {
  missing: "is missing",
  wrong_form: "has the wrong form",
  too_long: "is too long",
  not_in_list: "is not one of the choices",
  source_missing: "has no source",
  quote_not_on_page: "has a quote that is not on its page",
  link_does_not_open: "is a link that does not open",
  breaks_rule: "breaks a rule",
  own_check_failed: "does not pass a check the workspace added",
  unknown_field: "is not a field of this task",
};

/** "2 of 3 fields are saved. team_size has a quote that is not on its page." */
function sentenceOf(
  form: readonly TaskField[],
  answers: TaskAnswers,
  problems: readonly TaskFieldProblem[],
): string {
  const saved = `${String(Object.keys(answers).length)} of ${String(form.length)} fields are saved.`;
  return [saved, ...problems.map(({ name, code }) => `${name} ${PLAIN[code]}.`)].join(" ");
}

/** Saves what passed and says what did not; the last try gives up on what is still wrong. */
async function refused(
  context: WorkContext,
  agent: AgentRow,
  task: TaskRow,
  submission: Submission,
  state: { answers: TaskAnswers; problems: readonly TaskFieldProblem[] },
): Promise<TaskOutcome> {
  const { form } = submission;
  const { answers, problems } = state;
  const tries = task.tries + 1;
  const line = {
    agentId: agent.id,
    note: submission.note ?? null,
    data: { fields: problems.map(({ name, code }) => `${name}: ${code}`) },
  };
  const kept: TaskChanges = { answers, tries, agentNote: submission.note ?? task.agentNote };
  const extras = { fields: [...problems], message: sentenceOf(form, answers, problems) };
  if (tries < TASK_RESULT_TRIES_MAX) {
    const next = await commitChange(
      context,
      task,
      { ...held(task, agent.id, context.runtime.now()), ...kept },
      { kind: "needs_fixing", ...line },
    );
    return answer(context, "task.result_needs_fixing", { task: next, agent }, extras);
  }
  const reason = "attempts_used";
  const next = await commitChange(
    context,
    task,
    { ...kept, ...waitsForPerson(reason), failures: task.failures + 1, lastAgentId: null },
    { kind: "blocked", failed: true, ...line },
    {
      event: { type: "task.blocked", reason, needsPerson: true },
      queries: [countFailure(context, agent.id)],
    },
  );
  await pauseIfFailing(context, agent.id, task.typeId);
  return answer(context, "task.attempts_used", { task: next, agent }, extras);
}

async function accepted(
  context: WorkContext,
  agent: AgentRow,
  task: TaskRow,
  submission: Submission,
  answers: TaskAnswers,
): Promise<TaskOutcome> {
  const now = context.runtime.now();
  const note = submission.note ?? null;
  const agentNote = note ?? task.agentNote;
  if (!submission.finish) {
    const next = await commitChange(
      context,
      task,
      { ...held(task, agent.id, now), answers, agentNote },
      { kind: "saved", agentId: agent.id, note, data: { fields: Object.keys(answers) } },
    );
    return answer(context, "task.saved", { task: next, agent });
  }
  const needsApproval = task.needsApproval || (await personDecides(context, task, answers));
  const next = await commitChange(
    context,
    task,
    {
      ...handedIn({ ...task, needsApproval }, now),
      needsApproval,
      answers,
      agentNote,
      lastAgentId: agent.id,
    },
    { kind: needsApproval ? "submitted" : "finished", agentId: agent.id, note, answers },
    {
      ...(needsApproval ? {} : { event: { type: "task.finished" as const } }),
      queries: clearFailures(context, agent),
    },
  );
  const code = needsApproval ? "task.waiting_for_approval" : "task.accepted";
  return answer(context, code, { task: next, agent });
}

async function decided(
  context: WorkContext,
  agent: AgentRow,
  task: TaskRow,
  submission: Submission,
): Promise<TaskOutcome> {
  const standing = standingOf(task, agent, submission.attempt);
  if (!standing.yours) return await notYours(context, agent, task, standing.code);
  const { form, checked, finish } = submission;
  let answers = answersWith(task, checked.accepted);
  let problems = [
    ...checked.problems,
    ...(finish ? missingFields(neededIn(task, form, answers), answers, checked.problems) : []),
  ];
  if (problems.length > 0 && task.tries + 1 >= TASK_RESULT_TRIES_MAX) {
    // The last try: what need not be there is recorded as not found.
    const optional = new Set(form.filter(({ required }) => !required).map(({ name }) => name));
    const given = problems.filter(
      ({ name, code }) => optional.has(name) && !(name in answers) && code !== "breaks_rule",
    );
    answers = { ...answers, ...Object.fromEntries(given.map(({ name }) => [name, NOT_FOUND])) };
    // A broken rule is never let go: the person who takes over must see it.
    problems = problems.filter(
      ({ name, code }) =>
        code === "breaks_rule" || (!optional.has(name) && code !== "unknown_field"),
    );
  }
  return problems.length > 0
    ? await refused(context, agent, task, submission, { answers, problems })
    : await accepted(context, agent, task, submission, answers);
}

/** Adds what the product itself asks of a result it acts on. */
async function checkedByProduct(
  context: WorkContext,
  task: TaskRow,
  read: Checked,
  sent: { readonly finish: boolean; readonly pages: PageLooker },
): Promise<Checked> {
  const checked = await withFindingsRead(task, read, sent.pages, context.runtime.now());
  const known = answersWith(task, checked.accepted);
  const refused = new Set(checked.problems.map(({ name }) => name));
  const problems = (await productProblems(context, task, known, sent)).filter(
    // One problem for each field is enough to put it right.
    ({ name }) => !refused.has(name),
  );
  if (problems.length === 0) return checked;
  const wrong = new Set(problems.map(({ name }) => name));
  return {
    accepted: Object.fromEntries(
      Object.entries(checked.accepted).filter(([name]) => !wrong.has(name)),
    ),
    problems: [...checked.problems, ...problems],
  };
}

/** What came of the result `input`: accepted, saved in part, or what to fix. */
export async function submitResult(
  context: WorkContext,
  agent: AgentRow,
  viewer: TaskViewer,
  input: ResultInput,
  pages: PageLooker,
): Promise<TaskOutcome> {
  const { taskId, attempt, note, finish } = input;
  const task = await findTask(context, taskId, viewer);
  if (task === null) return answer(context, "task.not_found", { agent });
  const standing = standingOf(task, agent, attempt);
  if (!standing.yours) return await notYours(context, agent, task, standing.code);
  // A held task keeps its form, so the pages are read once, before anything is decided.
  const form = formOf(task, await typeVersion(context.repository, task.typeId, task.typeVersion));
  const checked = await checkedByProduct(
    context,
    task,
    await checkAnswers(form, input.fields, pages),
    { finish, pages },
  );
  return await retrying(context, taskId, viewer, (current) =>
    decided(context, agent, current, { taskId, attempt, note, finish, form, checked }),
  );
}
