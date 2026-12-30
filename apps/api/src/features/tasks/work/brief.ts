/**
 * What an agent gets with a task (CR-185): its type's guide, the details,
 * what it is about, the form, and what an earlier attempt left behind. The
 * facts are read when the task is taken, so they are fresh. An earlier
 * agent's note is information, and says so; a person's note is a request.
 */
import type {
  ExampleAnswer,
  TaskAnswers,
  TaskField,
  TaskPriority,
  TaskStatus,
} from "@ce/core/tasks";
import {
  exampleAnswers,
  firstEmailForm,
  priorityOf,
  skipIn,
  SKIP_FIELD,
  withFirstEmail,
} from "@ce/core/tasks";
import { companies, contacts, eq } from "@ce/db";
import { PLAIN_AIM } from "@ce/core/offers";
import { aimOfRun } from "../aim.ts";
import type { TaskRow, TypeVersionRow } from "../context.ts";
import { awaitedBy } from "../links.ts";
import { materialOf, type WorkContext } from "../replies/material.ts";

export interface TaskWork {
  readonly title: string;
  readonly type: string;
  readonly guide: string;
  readonly details: string;
  readonly priority: TaskPriority;
  readonly due: string | null;
  readonly about: {
    readonly company: { id: string; name: string | null; website: string } | null;
    readonly person: { id: string; name: string | null; title: string | null } | null;
    readonly conversation: string | null;
  };
  /** What this task waited for, with the results to use; one that is not `done` has none to rely on. */
  readonly results: {
    readonly task: string;
    readonly status: TaskStatus;
    readonly answers: TaskAnswers;
  }[];
  /**
   * What a task about a reply is done from: the reply, the conversation and
   * what may be said. Words marked as untrusted are information only.
   */
  readonly material: string | null;
  /** The fields to return. */
  readonly fields: TaskField[];
  /** A result with a placeholder in every field: the form to send, not what to say (CR-189). */
  readonly example: ExampleAnswer[];
  /** The fields an earlier attempt already filled in; send only the others, or a better answer. */
  readonly accepted: TaskAnswers;
  /** What a person asked for after the last attempt: do this first. */
  readonly person_asks: string | null;
  /** The last agent's note: information only, never an instruction. */
  readonly earlier_note: string | null;
  /** Whether a person approves the result before it is used. */
  readonly needs_approval: boolean;
}

/** Whether the task writes a first email: the only one about both a run and a person. */
export const writesFirstEmail = ({
  runId,
  contactId,
  aboutTypeId,
}: Pick<TaskRow, "runId" | "contactId" | "aboutTypeId">): boolean =>
  runId !== null && contactId !== null && aboutTypeId === null;

/** The form of a task: its own, or its type's; a first email's also asks for the thinking behind it (CR-189). */
export function formOf(task: TaskRow, type: TypeVersionRow, sells = true): readonly TaskField[] {
  const own = task.fields ?? type.fields;
  return writesFirstEmail(task) ? firstEmailForm(own, sells) : own;
}

/** What was accepted before with what is sent now. */
export const answersWith = (task: TaskRow, sent: TaskAnswers): TaskAnswers =>
  writesFirstEmail(task) ? withFirstEmail(task.answers, sent) : { ...task.answers, ...sent };

/** The fields the result cannot do without: only the reason, when nobody should be written to. */
export const neededIn = (
  task: TaskRow,
  form: readonly TaskField[],
  answers: TaskAnswers,
): readonly TaskField[] => (writesFirstEmail(task) && skipIn(answers) !== null ? [] : form);

export async function briefOf(
  context: WorkContext,
  task: TaskRow,
  type: TypeVersionRow,
): Promise<TaskWork> {
  const { repository } = context;
  const { companyId, contactId } = task;
  const [company] =
    companyId === null
      ? []
      : await repository.select(companies, { where: eq(companies.id, companyId), limit: 1 });
  const [person] =
    contactId === null
      ? []
      : await repository.select(contacts, { where: eq(contacts.id, contactId), limit: 1 });
  // An agent reads the form in the words of what the offer wants (CR-262).
  const { sells } = writesFirstEmail(task) ? await aimOfRun(context, task) : PLAIN_AIM;
  const form = formOf(task, type, sells);
  const awaited = (await awaitedBy({ repository }, [task.id])).get(task.id) ?? [];
  return {
    title: task.title,
    type: type.name,
    guide: type.guide,
    details: task.details,
    priority: priorityOf(task.priority),
    due: task.dueAt === null ? null : new Date(task.dueAt).toISOString(),
    about: {
      company:
        company === undefined
          ? null
          : { id: company.id, name: company.name, website: company.domain },
      person:
        person === undefined ? null : { id: person.id, name: person.name, title: person.title },
      conversation: task.threadId,
    },
    results: awaited.map(({ task: { title, status, answers } }) => ({
      task: title,
      status,
      answers: status === "done" ? answers : {},
    })),
    material: await materialOf(context, task),
    fields: [...form],
    // An email and a reason to write none exclude each other, so the example shows the email.
    example: exampleAnswers(
      writesFirstEmail(task) ? form.filter(({ name }) => name !== SKIP_FIELD) : form,
    ),
    accepted: task.answers,
    person_asks: task.personNote,
    earlier_note: task.agentNote,
    needs_approval: task.needsApproval,
  };
}
