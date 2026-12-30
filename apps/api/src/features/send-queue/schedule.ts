/**
 * Everyone's emails over time (CR-206): for each running enrolment the emails
 * that left and the ones still to go. One that is due stands at the time the
 * waiting list gives it (CR-202); a later one at the earliest it may leave,
 * its delay after the email before it, since how full its day will be is not
 * known yet. Nothing is stored.
 */
import { sendingPaused } from "../sequences/index.ts";
import { campaignEnded } from "../sequences/campaign-end.ts";
import { asc, inJsonList, resultSends } from "@ce/db";
import { upcoming, waitingEmails, type QueueContext, type Upcoming } from "./waiting.ts";

export const SCHEDULED_STATES = Object.freeze(["sent", "due", "planned", "held"] as const);

export interface ScheduledEmail {
  /** Which email of the sequence, from 1. */
  readonly step: number;
  /** `sent`: it left. `due`: it waits its turn. `planned`: not due yet. `held`: due, and sending is paused. */
  readonly state: (typeof SCHEDULED_STATES)[number];
  /** When it left or should; null while it is held. */
  readonly at: number | null;
}

export interface ScheduledPerson {
  readonly enrollmentId: string;
  readonly campaignId: string | null;
  readonly campaignName: string | null;
  readonly sequenceId: string;
  readonly name: string | null;
  readonly email: string;
  /** The recipient's. */
  readonly timeZone: string;
  readonly emails: ScheduledEmail[];
}

export interface Schedule {
  readonly items: ScheduledPerson[];
  /** Whether all sending of the workspace is paused. */
  readonly paused: boolean;
  /** False when the workspace has more running enrolments than were read. */
  readonly complete: boolean;
}

/** The next email and those behind it, each its delay after the one before. */
function toCome(
  step: number,
  next: Pick<ScheduledEmail, "state" | "at">,
  then: readonly number[],
): ScheduledEmail[] {
  const emails: ScheduledEmail[] = [{ step, ...next }];
  // Behind an email that is held, no time can be told.
  if (next.at === null) return emails;
  let at = next.at;
  for (const [index, delay] of then.entries()) {
    at += delay;
    emails.push({ step: step + index + 1, state: "planned", at });
  }
  return emails;
}

async function sentEmails({ runtime, workspaceId }: QueueContext, next: Upcoming) {
  const ids = [...next.byMailbox.values()].flat().map(({ row }) => row.id);
  const rows = await runtime.db.forWorkspace(workspaceId).select(resultSends, {
    where: inJsonList(resultSends.enrollmentId, ids),
    orderBy: [asc(resultSends.sentAt)],
  });
  const byPerson = new Map<string, ScheduledEmail[]>();
  for (const { enrollmentId, position, sentAt } of rows) {
    const email = { step: position, state: "sent" as const, at: sentAt };
    byPerson.set(enrollmentId, [...(byPerson.get(enrollmentId) ?? []), email]);
  }
  return byPerson;
}

const nextTime = ({ emails }: ScheduledPerson): number =>
  emails.find(({ state }) => state !== "sent")?.at ?? Number.NEGATIVE_INFINITY;

/** Everyone still in a sequence, those held first, then by when their next email goes. */
export async function schedule(context: QueueContext): Promise<Schedule> {
  const { runtime, logger, workspaceId } = context;
  const now = runtime.now();
  const next = await upcoming(context);
  const [waiting, sent, paused] = await Promise.all([
    waitingEmails(context, next),
    sentEmails(context, next),
    sendingPaused(runtime, logger, workspaceId),
  ]);
  const due = new Map(waiting.items.map((each) => [each.enrollmentId, each]));
  const items = [...next.byMailbox.values()]
    .flat()
    .map(({ row, coming, campaign }): ScheduledPerson => {
      const waits = due.get(row.id);
      const first: Pick<ScheduledEmail, "state" | "at"> =
        waits === undefined
          ? { state: "planned", at: Math.max(coming.from, now) }
          : { state: waits.expectedAt === null ? "held" : "due", at: waits.expectedAt };
      return {
        enrollmentId: row.id,
        campaignId: campaign?.id ?? null,
        campaignName: campaign?.name ?? null,
        sequenceId: row.sequenceId,
        name: row.name,
        email: row.address,
        timeZone: row.timeZone,
        emails: [
          ...(sent.get(row.id) ?? []),
          ...toCome(row.stepsSent + 1, first, coming.then ?? []).filter(
            ({ at }) => at === null || !campaignEnded(campaign, at, row.timeZone),
          ),
        ],
      };
    });
  items.sort((left, right) => nextTime(left) - nextTime(right));
  return { items, paused, complete: next.complete };
}
