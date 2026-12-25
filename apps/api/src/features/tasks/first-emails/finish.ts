/**
 * Putting an agent's first email in Review (CR-185): checked once more
 * against what is stored now, and saved. A
 * reopened task writes over its earlier email while nobody has decided on
 * it; after a decision nothing changes.
 */
import { skipIn, WRITE_FIRST_EMAIL } from "@ce/core/tasks";
import {
  angleFor,
  checkAngle,
  replaceAngleQuery,
  saveAngle,
  type AngleAnswer,
  type AngleCheckFailure,
  type AngleContext,
  type AngleReading,
  type AngleRow,
} from "../../angles/index.ts";
import { reviewOf } from "../../review/store.ts";
import type { TaskContext, TaskRow } from "../context.ts";
import { agentsById } from "../list.ts";
import { authorOf } from "../replies/apply.ts";
import type { WorkContext } from "../replies/material.ts";
import { angleAnswerIn } from "./answers.ts";
import { unlistedStatements } from "./human.ts";
import { emailOf } from "./plan.ts";

export const FIRST_EMAIL_AGENT = "agent";
export const writtenBy = (typeVersion: number) => `${WRITE_FIRST_EMAIL}.v${String(typeVersion)}`;

/** What even a person's own words cannot do without. */
const NEEDED: ReadonlySet<string> = new Set(["slot_missing", "data_missing"]);

const same = (angle: AngleRow, reading: AngleReading): boolean =>
  JSON.stringify([angle.slots, angle.claims]) === JSON.stringify([reading.slots, reading.claims]);

/** A statement nobody could check keeps the email from being approved unread, with a group. */
const unlisted = (answer: AngleAnswer, { company }: AngleContext): AngleCheckFailure[] =>
  unlistedStatements(answer, company.name).map((sentence) => ({
    check: "claim_uncited",
    detail: `No source is named for: ${sentence}`,
  }));

async function modelOf(context: TaskContext, task: TaskRow): Promise<string> {
  const agents = await agentsById(context, [task.lastAgentId]);
  return agents.get(task.lastAgentId ?? "")?.name ?? "agent";
}

export async function saveFirstEmail(context: WorkContext, task: TaskRow): Promise<void> {
  if (task.status !== "done" || task.contactId === null || task.runId === null) return;
  // The agent found no good reason to write (CR-189): the task keeps why.
  if (skipIn(task.answers) !== null) return;
  const email = await emailOf(context, task);
  if (email === null) return;
  const { repository, runtime, logger, workspaceId, correlationId } = context;
  const [earlier, decision] = await Promise.all([
    angleFor(repository, task.contactId, task.runId),
    reviewOf(repository, task.contactId, task.runId),
  ]);
  if (decision !== null) return;
  const answer = angleAnswerIn(task.answers);
  const read = checkAngle(answer, email.context);
  // The same event again.
  if (earlier !== null && same(earlier, read)) return;
  const author = await authorOf(context, task);
  // A person's own words are theirs to judge.
  const reading = author.person
    ? { ...read, failures: read.failures.filter(({ check }) => NEEDED.has(check)) }
    : { ...read, failures: [...read.failures, ...unlisted(answer, email.context)] };
  const model = author.person ? "person" : await modelOf(context, task);
  await saveAngle(
    { runtime, logger },
    { workspaceId, actor: author.userId, correlationId },
    {
      base: email.base,
      written: {
        answer,
        reading,
        provider: FIRST_EMAIL_AGENT,
        model,
        promptVersion: writtenBy(task.typeVersion),
      },
    },
    earlier === null ? undefined : replaceAngleQuery,
  );
}
