/**
 * Counting booked meetings (CR-158), per enrolment, on `meeting.booked` and
 * `meeting.cancelled`. A meeting is credited to one enrolment: the one that
 * last emailed who booked it, else the one that last emailed anyone at
 * their company. It counts once however many meetings they book, on the day
 * the enrolment's first email went (as replies do, CR-139), toward the step
 * and mailbox of the last email before the booking. When it is cancelled
 * the count goes, unless they hold another meeting.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import {
  and,
  desc,
  enrollments,
  eq,
  inJsonList,
  lte,
  meetings,
  or,
  resultEnrollments,
  resultSends,
  type ScopedRepository,
} from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { enrollmentsOf, peopleOf } from "../bookings/party.ts";
import { findMeeting } from "../bookings/read.ts";
import type { MeetingRow } from "../bookings/record.ts";
import { countQueries } from "./counts.ts";
import { enrollmentFacts, type EnrollmentFacts } from "./enrollment-facts.ts";
import { RESULT_HANDLERS } from "./enrollment-handlers.ts";
import { groupsOf } from "./groups.ts";
import { dayOf } from "./keys.ts";

const meetingSchema = z.object({ meetingId: idSchema("mtg") });

/** The last cold email before the booking to who booked, else to anyone at their company. */
async function lastSend(workspace: ScopedRepository, meeting: MeetingRow) {
  const rows = await workspace.select(enrollments, {
    where: enrollmentsOf(await peopleOf(workspace, meeting)),
  });
  if (rows.length === 0) return null;
  const sends = await workspace.select(resultSends, {
    where: and(
      inJsonList(
        resultSends.enrollmentId,
        rows.map((row) => row.id),
      ),
      lte(resultSends.sentAt, meeting.bookedAt),
    ),
    orderBy: [desc(resultSends.sentAt), desc(resultSends.messageId)],
  });
  const own = new Set(
    rows
      .filter(
        (row) =>
          row.address === meeting.address ||
          (row.contactId !== null && row.contactId === meeting.contactId),
      )
      .map((row) => row.id),
  );
  return sends.find((send) => own.has(send.enrollmentId)) ?? sends[0] ?? null;
}

function counted(workspace: ScopedRepository, facts: EnrollmentFacts, at: number, change: 1 | -1) {
  return countQueries(
    workspace,
    { day: dayOf(facts.firstSentAt ?? at), campaignId: facts.campaignId },
    groupsOf(facts, facts.meetingPosition, facts.meetingMailboxId),
    { meetings: change },
  );
}

export function meetingCounter(): EventHandler {
  return Object.freeze({
    name: RESULT_HANDLERS.meetingCounted,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { meetingId } = parseWith(meetingSchema, event.payload, {
        source: "meeting.booked payload",
      });
      const workspace = context.repository;
      const meeting = await findMeeting(workspace, meetingId);
      if (meeting?.status !== "booked") return;
      const send = await lastSend(workspace, meeting);
      const found = send === null ? null : await enrollmentFacts(workspace, send.enrollmentId);
      if (send === null || found === null || found.facts.meetingId !== null) return;
      const credit = {
        meetingId,
        meetingAt: meeting.bookedAt,
        meetingPosition: send.position,
        meetingMailboxId: send.mailboxId,
      };
      const facts = { ...found.facts, ...credit };
      for (const query of found.queries) context.add(query);
      context.add(
        workspace.update(
          resultEnrollments,
          credit,
          eq(resultEnrollments.enrollmentId, send.enrollmentId),
        ),
      );
      for (const query of counted(workspace, facts, meeting.bookedAt, 1)) context.add(query);
    },
  } satisfies EventHandler);
}

/** Another meeting they, or their company, still hold. */
async function otherMeeting(workspace: ScopedRepository, meeting: MeetingRow) {
  const [other] = await workspace.select(meetings, {
    where: and(
      eq(meetings.status, "booked"),
      or(
        eq(meetings.address, meeting.address),
        meeting.companyId === null ? undefined : eq(meetings.companyId, meeting.companyId),
      ),
    ),
    orderBy: [desc(meetings.bookedAt), desc(meetings.id)],
    limit: 1,
  });
  return other ?? null;
}

export function meetingUncounter(): EventHandler {
  return Object.freeze({
    name: RESULT_HANDLERS.meetingUncounted,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const { meetingId } = parseWith(meetingSchema, event.payload, {
        source: "meeting.cancelled payload",
      });
      const workspace = context.repository;
      const [facts] = await workspace.select(resultEnrollments, {
        where: eq(resultEnrollments.meetingId, meetingId),
        limit: 1,
      });
      const meeting = await findMeeting(workspace, meetingId);
      if (facts === undefined || meeting === null) return;
      const other = await otherMeeting(workspace, meeting);
      const credit =
        other === null
          ? { meetingId: null, meetingAt: null, meetingPosition: null, meetingMailboxId: null }
          : { meetingId: other.id };
      context.add(
        workspace.update(
          resultEnrollments,
          credit,
          eq(resultEnrollments.enrollmentId, facts.enrollmentId),
        ),
      );
      if (other !== null) return;
      for (const query of counted(workspace, facts, event.occurredAt, -1)) context.add(query);
    },
  } satisfies EventHandler);
}
