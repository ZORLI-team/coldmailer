/**
 * Recording one verified booking notice (CR-158): a booking by someone the
 * workspace knows becomes a `meetings` row with `meeting.booked` in the
 * same batch, a move changes that row's time, and a cancellation marks it
 * with `meeting.cancelled`. A booking by anyone else is not kept. Seeing
 * the same notice again changes nothing: a booking's id is recorded once,
 * and a cancelled one is never booked again. Notices can arrive out of
 * order (CR-223): one that cancels or moves a booking not heard of yet is
 * kept as a cancelled row with no address, so that the late one books nothing.
 */
import type { BookingNotice } from "@ce/adapters/scheduling";
import { createEvent, getEvent } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { and, eq, meetings, type Row, type ScopedRepository } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import type { ConnectionRow } from "./connections.ts";
import { partyOf } from "./party.ts";

export const BOOKING_ACTOR = "booking";

export type MeetingRow = Row<typeof meetings>;
/** `unknown`: nobody the workspace knows; `unchanged`: seen before, or neither books nor cancels. */
export type RecordOutcome = "booked" | "moved" | "cancelled" | "unknown" | "unchanged";

export interface RecordInput {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly workspaceId: Id<"ws">;
  readonly connection: Pick<ConnectionRow, "id" | "provider">;
  readonly correlationId: string;
}

async function meetingWith(
  repository: ScopedRepository,
  provider: ConnectionRow["provider"],
  externalId: string,
): Promise<MeetingRow | null> {
  const [row] = await repository.select(meetings, {
    where: and(eq(meetings.provider, provider), eq(meetings.externalId, externalId)),
    limit: 1,
  });
  return row ?? null;
}

function meetingEvent(
  input: RecordInput,
  type: "meeting.booked" | "meeting.cancelled",
  meeting: Pick<MeetingRow, "id" | "provider" | "contactId" | "companyId" | "startsAt">,
) {
  const { runtime } = input;
  return createEvent(
    getEvent(type, 1),
    {
      workspaceId: input.workspaceId,
      subject: `meeting:${meeting.id}`,
      actor: BOOKING_ACTOR,
      correlationId: input.correlationId,
      payload: {
        meetingId: meeting.id,
        provider: meeting.provider,
        contactId: meeting.contactId,
        companyId: meeting.companyId,
        startsAt: meeting.startsAt,
      },
    },
    { newId: runtime.newId, now: runtime.now },
  );
}

/** Keeps that this booking is over, so a notice of it that comes late, or again, books nothing. */
function overQuery(input: RecordInput, externalId: string) {
  const { runtime, connection } = input;
  const now = runtime.now();
  return runtime.db.forWorkspace(input.workspaceId).insert(
    meetings,
    {
      ...{ id: runtime.newId("mtg"), connectionId: connection.id, provider: connection.provider },
      ...{ externalId, address: "", contactId: null, companyId: null, startsAt: null },
      ...{ status: "cancelled" as const, bookedAt: now, cancelledAt: now },
    },
    { ignoreConflicts: true },
  );
}

async function booked(
  input: RecordInput,
  notice: Extract<BookingNotice, { kind: "booked" }>,
): Promise<RecordOutcome> {
  const { runtime, connection } = input;
  const repository = runtime.db.forWorkspace(input.workspaceId);
  const { provider } = connection;
  const { externalId, startsAt } = notice;
  if ((await meetingWith(repository, provider, externalId)) !== null) return "unchanged";
  const before =
    notice.replaces === null ? null : await meetingWith(repository, provider, notice.replaces);
  if (before?.status === "booked") {
    await runtime.db.batch([
      repository.update(meetings, { externalId, startsAt }, eq(meetings.id, before.id)),
      // After the row took the new id: the old one is free, and must book nothing again.
      overQuery(input, before.externalId),
    ]);
    return "moved";
  }
  const party = await partyOf(repository, notice.attendees);
  if (party === null) return "unknown";
  const meeting = {
    ...party,
    id: runtime.newId("mtg"),
    connectionId: connection.id,
    provider,
    externalId,
    startsAt,
    status: "booked" as const,
    bookedAt: runtime.now(),
    cancelledAt: null,
  };
  const uow = repository.unitOfWork().add(repository.insert(meetings, meeting));
  if (notice.replaces !== null) uow.add(overQuery(input, notice.replaces));
  await commitAndDispatch(
    runtime,
    uow,
    [meetingEvent(input, "meeting.booked", meeting)],
    input.logger,
  );
  return "booked";
}

async function cancelled(input: RecordInput, externalId: string): Promise<RecordOutcome> {
  const { runtime, connection } = input;
  const repository = runtime.db.forWorkspace(input.workspaceId);
  const meeting = await meetingWith(repository, connection.provider, externalId);
  if (meeting === null) {
    await runtime.db.batch([overQuery(input, externalId)]);
    return "unknown";
  }
  if (meeting.status !== "booked") return "unchanged";
  const uow = repository
    .unitOfWork()
    .add(
      repository.update(
        meetings,
        { status: "cancelled", cancelledAt: runtime.now() },
        eq(meetings.id, meeting.id),
      ),
    );
  await commitAndDispatch(
    runtime,
    uow,
    [meetingEvent(input, "meeting.cancelled", meeting)],
    input.logger,
  );
  return "cancelled";
}

export function recordNotice(input: RecordInput, notice: BookingNotice): Promise<RecordOutcome> {
  if (notice.kind === "booked") return booked(input, notice);
  if (notice.kind === "cancelled") return cancelled(input, notice.externalId);
  return Promise.resolve("unchanged");
}
