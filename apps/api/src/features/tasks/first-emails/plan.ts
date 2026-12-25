/**
 * What an agent writes a first email from (CR-185): the plan, read again
 * whenever it is needed, so an offer changed meanwhile is the one the
 * result is checked against.
 */
import type { Id } from "@ce/core/ids";
import { contacts, eq } from "@ce/db";
import { evidenceOf } from "../../../workflows/research/store.ts";
import {
  anglePlanFor,
  angleMaterial,
  type AngleContext,
  type AnglePlan,
} from "../../angles/index.ts";
import { wordingFor } from "../../review/as-sent.ts";
import type { TaskContext, TaskRow } from "../context.ts";
import { briefOfTask, type Brief } from "../research/asks.ts";
import { learnedText } from "./learned.ts";

/** What the researcher concluded, and what was seen on a page nobody could check. */
const guessesOf = ({ facts }: Brief): string[] =>
  (facts?.findings ?? [])
    .filter(({ seen, checked }) => !seen || checked !== true)
    .map(({ fact }) => fact);

/** The plan of a finished run; null when it was researched again, is thin or no longer fits. */
export async function planOf(
  context: Pick<TaskContext, "runtime" | "repository" | "workspaceId" | "logger">,
  run: { readonly companyId: string | null; readonly runId: string | null },
): Promise<{ plan: AnglePlan; brief: Brief } | null> {
  const brief = await briefOfTask(context, run);
  if (brief?.status !== "completed") return null;
  const plan = await anglePlanFor(
    context,
    {
      workspaceId: context.workspaceId,
      companyId: brief.companyId as Id<"co">,
      personaId: brief.personaId as Id<"prs">,
      personaVersion: brief.personaVersion,
      runId: brief.runId as Id<"cor">,
      actor: brief.startedBy,
    },
    {
      run: brief.run,
      thin: false,
      brief: brief.brief,
      evidence: await evidenceOf(context.repository, brief.companyId, brief.run),
      guesses: guessesOf(brief),
    },
  );
  return plan === null ? null : { plan, brief };
}

export async function personOf(
  { repository }: Pick<TaskContext, "repository">,
  contactId: string | null,
) {
  if (contactId === null) return null;
  const [person] = await repository.select(contacts, {
    where: eq(contacts.id, contactId),
    limit: 1,
  });
  return person ?? null;
}

/** Everything the email of a task is written from and checked against. */
export async function emailOf(context: TaskContext, task: TaskRow) {
  const [planned, person] = await Promise.all([
    planOf(context, task),
    personOf(context, task.contactId),
  ]);
  if (planned === null || person === null) return null;
  const { plan, brief } = planned;
  return { brief, base: plan.baseFor(person), context: await plan.contextFor(person) };
}

/** The email the texts go into, when the campaign that sends it words its own around them (CR-186). */
async function campaignWording(
  { runtime, workspaceId }: TaskContext,
  { personaId }: Brief,
  { template }: AngleContext,
): Promise<string[]> {
  const wording = await wordingFor(runtime.db, workspaceId, { personaId }, { sequenceId: null });
  if (wording === null) return [];
  const { campaign, subjects, body } = wording;
  if (body === template.body && subjects.every((subject) => subject === template.subject))
    return [];
  return [
    [
      `The campaign "${campaign.name}" puts your texts into this email. It may leave some out here and use them in a later one, so write every text, and write them so that this reads well as a whole:`,
      ...subjects.map((subject) => `Subject: ${subject}`),
      body,
    ].join("\n"),
  ];
}

export async function toWrite(context: TaskContext, task: TaskRow): Promise<string | null> {
  const email = await emailOf(context, task);
  if (email === null) return null;
  const [sentAs, learned] = await Promise.all([
    campaignWording(context, email.brief, email.context),
    learnedText(context, email.brief.personaId),
  ]);
  return [angleMaterial(email.context), ...learned, ...sentAs].join("\n\n");
}
