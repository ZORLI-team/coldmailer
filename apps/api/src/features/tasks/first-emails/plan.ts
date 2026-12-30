/**
 * What an agent writes a first email from (CR-185): the plan, read again
 * whenever it is needed, so an offer changed meanwhile is the one the
 * result is checked against.
 */
import type { Id } from "@ce/core/ids";
import { FOLLOW_UP_MAX_WORDS } from "@ce/core/constants";
import { PLAIN_AIM } from "@ce/core/offers";
import { followUpsIn } from "@ce/core/tasks";
import { contacts, eq } from "@ce/db";
import { evidenceOf } from "../../../workflows/research/store.ts";
import {
  anglePlanFor,
  angleMaterial,
  type AngleContext,
  type AnglePlan,
} from "../../angles/index.ts";
import { followUpSlotsOf, wordingFor, type Wording } from "../../review/as-sent.ts";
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
  const [base, about] = [plan.baseFor(person), await plan.contextFor(person)];
  const followUps = followUpsIn(task.fields);
  if (followUps.length === 0) return { brief, base, context: about };
  return {
    brief,
    base: { ...base, template: { ...base.template, followUps } },
    context: { ...about, template: { ...about.template, followUps } },
  };
}

/** The follow-ups the campaign that would send the email leaves to be written for each person (CR-197). */
export async function followUpsWanted(
  { runtime, workspaceId }: Pick<TaskContext, "runtime" | "workspaceId">,
  { personaId }: Pick<Brief, "personaId">,
): Promise<string[]> {
  const wording = await wordingFor(
    runtime.db,
    workspaceId,
    { personaId },
    { now: runtime.now(), sequenceId: null },
  );
  return wording === null ? [] : followUpSlotsOf(wording);
}

/** How the follow-ups are written, and the emails their texts go into. */
function followUpLines({ template, offer }: AngleContext, wording: Wording | null): string[] {
  const slots = template.followUps ?? [];
  if (slots.length === 0) return [];
  const { sells } = offer?.aim ?? PLAIN_AIM;
  const other = sells ? "another side of the same problem" : "another reason why it fits them";
  return [
    [
      `Write the follow-ups too: ${slots.join(", ")}. Each goes out days later in the same conversation, and only if nobody has answered. A person approves them together with the first email.`,
      `Each one gives a reason of its own to answer: another fact about the company, an offer fact you have not used, or ${other}. Never repeat a sentence of an earlier email, say that you are following up, or mention that they did not answer.`,
      `Write one to three full sentences, at most ${String(FOLLOW_UP_MAX_WORDS)} words, without a greeting or a signature. It is read days or weeks from now, so say nothing that is only true today, such as "this week". When the material has nothing more to state, ask one short, different question and state nothing.`,
      "The rules for facts hold here too: list each statement about the company or the offer in facts.",
      ...(wording?.later ?? []).map(
        ({ delayDays, body }) =>
          `Sent ${String(delayDays)} days after the email before it:\n${body}`,
      ),
    ].join("\n"),
  ];
}

/** The email the texts go into, when the campaign that sends it words its own around them (CR-186). */
function campaignWording({ template }: AngleContext, wording: Wording | null): string[] {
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
  const { personaId } = email.brief;
  const [wording, learned] = await Promise.all([
    wordingFor(
      context.runtime.db,
      context.workspaceId,
      { personaId },
      { now: context.runtime.now(), sequenceId: null },
    ),
    learnedText(context, email.brief.personaId),
  ]);
  return [
    angleMaterial(email.context),
    ...learned,
    ...campaignWording(email.context, wording),
    ...followUpLines(email.context, wording),
  ].join("\n\n");
}
