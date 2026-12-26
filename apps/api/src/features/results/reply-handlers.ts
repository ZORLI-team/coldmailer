/**
 * Counting replies and unsubscribes (F-043), per enrolment, on
 * `triage.completed` and `unsubscribe.received`. A reply counts once for
 * its enrolment, toward the step and mailbox of the last cold email sent in
 * its thread before it; it is positive once triage labels a reply
 * interested or a meeting request. A person correcting the label of the
 * reply that was counted moves the counts with it. Automatic mail
 * (auto-replies, absence notices, bounces) is not a reply. An unsubscribe
 * (a reply asking to stop, or the one-click link of a cold email) counts
 * once per enrolment. Opens are never read (AC-F043-1).
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import {
  and,
  asc,
  desc,
  eq,
  messages,
  resultEnrollments,
  type Row,
  type ScopedRepository,
  triageResults,
} from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { TRIAGE_INTENTS, type TriageIntent } from "../triage/intents.ts";
import { countQueries } from "./counts.ts";
import { enrollmentFacts, type EnrollmentFacts } from "./enrollment-facts.ts";
import { RESULT_HANDLERS } from "./enrollment-handlers.ts";
import { groupsOf } from "./groups.ts";
import { dayOf, NOT_A_REPLY, POSITIVE_INTENTS, stepOf } from "./keys.ts";

const triagedSchema = z.object({
  messageId: idSchema("msg"),
  threadId: idSchema("thr"),
  intent: z.enum(TRIAGE_INTENTS),
});
const unsubscribeSchema = z.object({
  source: z.enum(["one_click", "confirm_page", "reply"]),
  messageId: idSchema("msg").nullable(),
});

type Message = Row<typeof messages>;

/** The last cold email sent in the thread: the step a reply answers. */
async function answeredStep(workspace: ScopedRepository, threadId: string) {
  const cold = await workspace.select(messages, {
    where: and(eq(messages.threadId, threadId), eq(messages.purpose, "cold")),
    orderBy: [desc(messages.sentAt), desc(messages.createdAt), desc(messages.id)],
    limit: 1,
  });
  const message: Message | undefined = cold[0];
  const step = stepOf(message?.idempotencyKey ?? null);
  return message === undefined || step === null ? null : { ...step, mailboxId: message.mailboxId };
}

interface Outcome {
  replied: boolean;
  positive: boolean;
  unsubscribed: boolean;
  /** The label shown, and the reply it is of: automatic mail changes neither (CR-220). */
  intent: string | null;
  labelMessageId: string | null;
}

type Label = Pick<Row<typeof triageResults>, "messageId" | "intent">;

const isAnswer = ({ intent }: Label) =>
  intent !== null && !NOT_A_REPLY.includes(intent as TriageIntent);

/** The enrolment's outcome once this triaged message is taken into account. */
function outcomeAfter(facts: EnrollmentFacts, label: Label, unsubscribed: boolean): Outcome {
  if (!isAnswer(label))
    return {
      replied: facts.replied,
      positive: facts.positive,
      unsubscribed,
      intent: facts.intent,
      labelMessageId: facts.labelMessageId,
    };
  const positive = facts.positive || POSITIVE_INTENTS.includes(label.intent as TriageIntent);
  return { ...label, labelMessageId: label.messageId, replied: true, positive, unsubscribed };
}

/**
 * The outcome told anew from every label of the thread, the newest last: what
 * a person relabelling a reply leaves (CR-220).
 */
async function outcomeRelabelled(
  workspace: ScopedRepository,
  threadId: string,
  label: Label,
  unsubscribed: boolean,
): Promise<Outcome> {
  const stored = await workspace.select(triageResults, {
    where: and(eq(triageResults.threadId, threadId), eq(triageResults.status, "completed")),
    orderBy: [asc(triageResults.createdAt), asc(triageResults.messageId)],
  });
  const answers = [...stored.filter((each) => each.messageId !== label.messageId), label].filter(
    isAnswer,
  );
  const shown = answers.at(-1);
  return {
    replied: shown !== undefined,
    positive: answers.some((each) => POSITIVE_INTENTS.includes(each.intent as TriageIntent)),
    unsubscribed,
    intent: shown?.intent ?? null,
    labelMessageId: shown?.messageId ?? null,
  };
}

const delta = (after: boolean, before: boolean) => Number(after) - Number(before);

/**
 * The day an enrolment's outcome counts on: the day its first cold email
 * went, so a period's replies are those of the people it contacted
 * (CR-139); the event's own day when no send was counted.
 */
function cohortDay(facts: EnrollmentFacts, occurredAt: number): string {
  return dayOf(facts.firstSentAt ?? occurredAt);
}

export function replyCounter(): EventHandler {
  return Object.freeze({
    name: RESULT_HANDLERS.replyCounted,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(triagedSchema, event.payload, {
        source: "triage.completed payload",
      });
      const workspace = context.repository;
      const step = await answeredStep(workspace, payload.threadId);
      const found = step === null ? null : await enrollmentFacts(workspace, step.enrollmentId);
      if (step === null || found === null) return;
      for (const query of found.queries) context.add(query);
      const { facts } = found;
      const { intent } = payload;
      const label = { messageId: payload.messageId, intent };
      const unsubscribed = facts.unsubscribed || intent === "unsubscribe";
      // A person relabelled the reply that was counted: its counts follow the new label.
      const { intent: shownIntent, ...after } =
        facts.replied && facts.labelMessageId === payload.messageId
          ? await outcomeRelabelled(workspace, payload.threadId, label, unsubscribed)
          : outcomeAfter(facts, label, unsubscribed);
      const firstReply = after.replied && !facts.replied;
      const position = firstReply ? step.position : facts.replyPosition;
      const mailboxId = firstReply ? step.mailboxId : facts.replyMailboxId;
      context.add(
        workspace.update(
          resultEnrollments,
          {
            ...after,
            threadId: payload.threadId,
            intent: shownIntent,
            replyPosition: after.replied ? position : null,
            replyMailboxId: after.replied ? mailboxId : null,
            repliedAt: after.replied ? (facts.repliedAt ?? event.occurredAt) : null,
            ...(after.unsubscribed &&
              !facts.unsubscribed && {
                unsubscribePosition: position ?? step.position,
                unsubscribeMailboxId: mailboxId ?? step.mailboxId,
              }),
            unsubscribedAt: after.unsubscribed ? (facts.unsubscribedAt ?? event.occurredAt) : null,
          },
          eq(resultEnrollments.enrollmentId, facts.enrollmentId),
        ),
      );
      const queries = countQueries(
        workspace,
        { day: cohortDay(facts, event.occurredAt), campaignId: facts.campaignId },
        groupsOf(facts, position ?? step.position, mailboxId ?? step.mailboxId),
        {
          replied: delta(after.replied, facts.replied),
          positive: delta(after.positive, facts.positive),
          unsubscribed: delta(after.unsubscribed, facts.unsubscribed),
        },
      );
      for (const query of queries) context.add(query);
    },
  } satisfies EventHandler);
}

export function unsubscribeCounter(): EventHandler {
  return Object.freeze({
    name: RESULT_HANDLERS.unsubscribeCounted,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(unsubscribeSchema, event.payload, {
        source: "unsubscribe.received payload",
      });
      // A reply asking to stop is counted from its triage label.
      if (payload.source === "reply" || payload.messageId === null) return;
      const workspace = context.repository;
      const sent = await workspace.select(messages, {
        where: eq(messages.id, payload.messageId),
        limit: 1,
      });
      const message = sent[0];
      const step = stepOf(message?.idempotencyKey ?? null);
      if (message === undefined || step === null) return;
      const found = await enrollmentFacts(workspace, step.enrollmentId);
      if (found === null || found.facts.unsubscribed) return;
      for (const query of found.queries) context.add(query);
      const { facts } = found;
      context.add(
        workspace.update(
          resultEnrollments,
          {
            unsubscribed: true,
            unsubscribedAt: event.occurredAt,
            unsubscribePosition: step.position,
            unsubscribeMailboxId: message.mailboxId,
          },
          eq(resultEnrollments.enrollmentId, facts.enrollmentId),
        ),
      );
      const queries = countQueries(
        workspace,
        { day: cohortDay(facts, event.occurredAt), campaignId: facts.campaignId },
        groupsOf(facts, step.position, message.mailboxId),
        { unsubscribed: 1 },
      );
      for (const query of queries) context.add(query);
    },
  } satisfies EventHandler);
}
