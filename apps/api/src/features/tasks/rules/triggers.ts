/**
 * What happened, as the rules look at it (CR-185): the product's events with
 * the campaign and persona the person was written to for, which a rule may
 * ask for. Only these five start a rule, and none of them comes from a task
 * that a rule added.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { REPLY_LABELS, type ReplyLabel } from "@ce/core/tasks";
import { parseWith } from "@ce/core/validation";
import {
  campaigns,
  contacts,
  desc,
  enrollments,
  eq,
  or,
  triageResults,
  type ScopedRepository,
} from "@ce/db";
import { z } from "zod";
import type { Trigger } from "./run.ts";

type Reading = { readonly repository: ScopedRepository };

const NOTHING = {
  companyId: null,
  contactId: null,
  conversation: null,
  personaId: null,
  campaignId: null,
  label: null,
  wantsToSee: false,
  date: null,
} as const satisfies Omit<Trigger, "start" | "cause">;

const contact = { contactId: idSchema("ct").nullable() };
const company = { companyId: idSchema("co").nullable() };
const conversation = {
  messageId: idSchema("msg"),
  threadId: idSchema("thr"),
  mailboxId: idSchema("mbx"),
};
const labelled = z.object({ ...conversation, ...contact, ...company, intent: z.string() });
const scored = z.object({
  companyId: idSchema("co"),
  personaId: idSchema("prs"),
  status: z.string(),
});
const followUp = z.object({ ...conversation, ...contact, dueOn: z.string() });
const booked = z.object({
  ...contact,
  ...company,
  meetingId: idSchema("mtg"),
  startsAt: z.number().nullable(),
});
const completed = z.object({ enrollmentId: idSchema("enr") });

const NOT_FOUND = { personaId: null, campaignId: null } as const;

async function campaignOf({ repository }: Reading, sequenceId: string | undefined) {
  if (sequenceId === undefined) return NOT_FOUND;
  const [campaign] = await repository.select(campaigns, {
    where: eq(campaigns.sequenceId, sequenceId),
    orderBy: [desc(campaigns.createdAt)],
    limit: 1,
  });
  return campaign === undefined
    ? NOT_FOUND
    : { personaId: campaign.personaId, campaignId: campaign.id };
}

/** The campaign that last wrote to the person, with its persona, and their company. */
async function writtenFor({ repository }: Reading, contactId: string | null) {
  if (contactId === null) return { ...NOT_FOUND, companyId: null };
  const [person] = await repository.select(contacts, {
    where: eq(contacts.id, contactId),
    limit: 1,
  });
  const address = person?.email ?? null;
  const [enrollment] = await repository.select(enrollments, {
    where: or(
      eq(enrollments.contactId, contactId),
      address === null ? undefined : eq(enrollments.address, address.toLowerCase()),
    ),
    orderBy: [desc(enrollments.createdAt)],
    limit: 1,
  });
  return {
    ...(await campaignOf({ repository }, enrollment?.sequenceId)),
    companyId: person?.companyId ?? null,
  };
}

const dayOf = (time: number | null) =>
  time === null ? null : new Date(time).toISOString().slice(0, 10);

const labelOf = (intent: string): ReplyLabel | null => {
  const found = Object.entries(REPLY_LABELS).find(([, each]) => each === intent);
  return (found?.[0] as ReplyLabel | undefined) ?? null;
};

/** A reply that has its label. */
export async function replyTrigger(reading: Reading, payload: unknown): Promise<Trigger> {
  const reply = parseWith(labelled, payload, { source: "triage.completed payload" });
  const { messageId, threadId, mailboxId, contactId } = reply;
  const [written, [read]] = await Promise.all([
    writtenFor(reading, contactId),
    reading.repository.select(triageResults, {
      where: eq(triageResults.messageId, messageId),
      limit: 1,
    }),
  ]);
  return {
    ...NOTHING,
    ...written,
    start: "reply_labelled",
    cause: messageId,
    companyId: reply.companyId ?? written.companyId,
    contactId,
    conversation: { messageId, threadId, mailboxId },
    label: labelOf(reply.intent),
    wantsToSee: read?.details?.wantsToSee === true,
  };
}

async function noAnswerTrigger(reading: Reading, payload: unknown): Promise<Trigger | null> {
  const { enrollmentId } = parseWith(completed, payload, {
    source: "enrollment.completed payload",
  });
  const [enrollment] = await reading.repository.select(enrollments, {
    where: eq(enrollments.id, enrollmentId),
    limit: 1,
  });
  if (enrollment === undefined) return null;
  const { contactId, companyId, sequenceId } = enrollment;
  return {
    ...NOTHING,
    ...(await campaignOf(reading, sequenceId)),
    ...{ start: "no_answer", cause: enrollmentId, companyId, contactId },
  };
}

/** The trigger an event is; null when it starts no rule. */
export async function triggerOf(reading: Reading, event: EventEnvelope): Promise<Trigger | null> {
  const { type, payload } = event;
  const source = `${type} payload`;
  switch (type) {
    case "triage.completed":
      return await replyTrigger(reading, payload);
    case "company.scored": {
      const { companyId, personaId, status } = parseWith(scored, payload, { source });
      if (status !== "accepted") return null;
      const cause = `${companyId}:${personaId}`;
      return { ...NOTHING, start: "company_fits", cause, companyId, personaId };
    }
    case "follow_up.due": {
      const due = parseWith(followUp, payload, { source });
      const { messageId, threadId, mailboxId, contactId, dueOn } = due;
      return {
        ...NOTHING,
        ...(await writtenFor(reading, contactId)),
        ...{ start: "follow_up_due", cause: `${messageId}:${dueOn}`, contactId, date: dueOn },
        conversation: { messageId, threadId, mailboxId },
      };
    }
    case "meeting.booked": {
      const { meetingId, startsAt, ...who } = parseWith(booked, payload, { source });
      const written = await writtenFor(reading, who.contactId);
      return {
        ...NOTHING,
        ...written,
        ...{ start: "meeting_booked", cause: meetingId, contactId: who.contactId },
        companyId: who.companyId ?? written.companyId,
        date: dayOf(startsAt),
      };
    }
    case "enrollment.completed":
      return await noAnswerTrigger(reading, payload);
    default:
      return null;
  }
}
