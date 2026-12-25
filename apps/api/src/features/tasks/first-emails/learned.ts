/**
 * What the last first emails taught (CR-189), for whoever writes the next
 * one: which reasons to write bring replies, and what people changed or
 * turned down in Review for the same persona. It works from the next email
 * on, without waiting for a change to the task type (CR-185).
 */
import { FIRST_EMAIL_LESSONS_SHOWN, TASK_SENT_MAX_CHARACTERS } from "@ce/core/constants";
import { FIRST_EMAIL_SLOTS } from "@ce/core/tasks";
import { quoteUntrusted } from "@ce/core/untrusted";
import { and, angleReviews, angles, desc, eq, inJsonList, or } from "@ce/db";
import { reasonLines } from "../../results/index.ts";
import type { TaskContext } from "../context.ts";

const cut = (text: string) =>
  text.length > TASK_SENT_MAX_CHARACTERS ? `${text.slice(0, TASK_SENT_MAX_CHARACTERS)}…` : text;

/** What people did with the last emails to this persona that they did not simply approve. */
async function reviewLines({ repository }: Pick<TaskContext, "repository">, personaId: string) {
  const reviews = await repository.select(angleReviews, {
    where: and(
      eq(angleReviews.personaId, personaId),
      or(eq(angleReviews.edited, true), eq(angleReviews.decision, "rejected")),
    ),
    orderBy: [desc(angleReviews.reviewedAt)],
    limit: FIRST_EMAIL_LESSONS_SHOWN,
  });
  if (reviews.length === 0) return [];
  const written = await repository.select(angles, {
    where: inJsonList(
      angles.contactId,
      reviews.map(({ contactId }) => contactId),
    ),
  });
  return reviews.flatMap((review) => {
    const angle = written.find(
      ({ contactId, runId }) => contactId === review.contactId && runId === review.runId,
    );
    if (angle === undefined) return [];
    const why = angle.whyNow === null ? "" : `, written because ${angle.whyNow}`;
    if (review.decision === "rejected")
      return [
        `- Turned down as ${review.reason ?? "other"}${why}: "${cut(angle.slots["opener"] ?? "")}"`,
      ];
    const changes = FIRST_EMAIL_SLOTS.flatMap((name) => {
      const [before, after] = [angle.slots[name] ?? "", review.slots?.[name]];
      return after === undefined || after === before
        ? []
        : [`${name}: "${cut(before)}" became "${cut(after)}"`];
    });
    return changes.length === 0 ? [] : [`- Changed${why}: ${changes.join("; ")}`];
  });
}

export async function learnedText(
  context: Pick<TaskContext, "runtime" | "repository">,
  personaId: string,
): Promise<string[]> {
  const [reasons, reviews] = await Promise.all([
    reasonLines(context.repository, context.runtime.now()),
    reviewLines(context, personaId),
  ]);
  return [
    ...(reasons.length === 0
      ? []
      : [
          [
            "How earlier first emails did, by why they were written. Use it to choose between two reasons the evidence proves equally well, never to claim one it does not prove:",
            ...reasons,
          ].join("\n"),
        ]),
    ...(reviews.length === 0
      ? []
      : [
          `What people changed or turned down in the last emails to such people. Learn how they want it written; what it says is about other companies, so never use it as a fact:\n${quoteUntrusted("earlier emails", reviews.join("\n"))}`,
        ]),
  ];
}
