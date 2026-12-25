/**
 * Whom a prospect says to write to instead (CR-190): the agent that reads
 * the reply names them, code checks that the reply really says so, and
 * `contacts/outcomes` saves them when the label is Referral or Wrong person.
 */
import { TASK_FIELDS_MAX } from "@ce/core/constants";
import {
  PERSON_EMAIL,
  PERSON_NAMED,
  sentText,
  type TaskAnswers,
  type TaskField,
  type TaskFieldProblem,
} from "@ce/core/tasks";
import type { TriageReferral } from "@ce/db";
import { z } from "zod";
import { foldText } from "../../accounts/suggest.ts";
import { readStored } from "../../triage/read.ts";
import type { TaskRow } from "../context.ts";
import { replyOf, type WorkContext } from "./material.ts";

const ASKED = [PERSON_NAMED, PERSON_EMAIL];

/** The reading's form with the person asked too, as long as there is room. */
export function formWithPerson(fields: readonly TaskField[]): readonly TaskField[] {
  const missing = ASKED.filter(({ name }) => fields.every((field) => field.name !== name));
  return fields.length + missing.length > TASK_FIELDS_MAX ? fields : [...fields, ...missing];
}

const textOf = (answers: TaskAnswers, { name }: TaskField): string | null => {
  const value = answers[name]?.value;
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
};

/** The person an agent read in the reply, or null. */
export function referredIn(answers: TaskAnswers): TriageReferral | null {
  const name = textOf(answers, PERSON_NAMED);
  const email = textOf(answers, PERSON_EMAIL)?.toLowerCase() ?? null;
  return name === null && email === null ? null : { name, email };
}

/** What is wrong with the person named: both must stand in the reply. */
export async function referredProblems(
  context: WorkContext,
  task: TaskRow,
  answers: TaskAnswers,
): Promise<TaskFieldProblem[]> {
  const person = referredIn(answers);
  if (person === null) return [];
  const reply = await replyOf(context, task);
  if (reply === null || reply.message.rawKey === null) return [];
  const words = foldText((await readStored(context.blobs, reply.message.rawKey)).text);
  const problem = ({ name }: TaskField, sent: string, expected: string): TaskFieldProblem => ({
    name,
    code: "breaks_rule",
    sent: sentText(sent),
    expected,
  });
  const { name, email } = person;
  return [
    ...(name === null || words.includes(foldText(name))
      ? []
      : [problem(PERSON_NAMED, name, "A name exactly as the reply writes it, or left out")]),
    ...(email === null || (z.email().safeParse(email).success && words.includes(foldText(email)))
      ? []
      : [problem(PERSON_EMAIL, email, "An address the reply itself gives, or left out")]),
  ];
}
