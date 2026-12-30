/**
 * The emails waiting to be sent (CR-202): every running enrolment whose next
 * step is due, with what it waits for and when it should go. The times come
 * from each mailbox's coordinator, which lays the emails out in the turns the
 * engine asks with; follow-ups that fall due later are laid out too, since
 * they go first, but are not listed. People of a campaign that is not running
 * wait for a person, not for a mailbox, so they are left out.
 */
import { campaignThatMade } from "../sequences/campaign-window.ts";
import { SEND_QUEUE_MAX } from "@ce/core/constants";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { asc, enrollments, eq, inJsonList, mailboxes, type Database, type Row } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import type { ForecastInput, MailboxCoordinator } from "../../objects/mailbox-coordinator/index.ts";
import { sendingPolicy } from "../send/index.ts";
import {
  delayOf,
  dueAt,
  sendingPaused,
  sendWindowOf,
  stepsOf,
  turnOf,
} from "../sequences/index.ts";
import { campaignEnded } from "../sequences/campaign-end.ts";
import { campaignHolds, campaignsOfSequences, type CampaignRow } from "../sequences/campaign.ts";
import { mailboxBlocked } from "./blocked.ts";

type EnrollmentRow = Row<typeof enrollments>;
type Coming = ForecastInput["coming"][number];

export interface QueueContext {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  readonly coordinators: DurableObjectNamespace<MailboxCoordinator>;
  readonly workspaceId: Id<"ws">;
}

export interface WaitingEmail {
  readonly enrollmentId: string;
  readonly sequenceId: string;
  readonly campaignId: string | null;
  readonly campaignName: string | null;
  readonly name: string | null;
  readonly email: string;
  /** The recipient's. */
  readonly timeZone: string;
  readonly mailboxId: string;
  readonly mailboxAddress: string;
  /** Which email of the sequence, from 1. */
  readonly step: number;
  /** `gap`: next, after the gap between emails. `paused`: until sending is resumed or its mailbox can send again. */
  readonly waitsFor: "gap" | "daily_cap" | "window" | "paused";
  /** About when it should go; null while it is paused. */
  readonly expectedAt: number | null;
}

export interface Waiting {
  readonly items: WaitingEmail[];
  /** False when the workspace has more running enrolments than were read. */
  readonly complete: boolean;
}

interface Next {
  readonly row: EnrollmentRow;
  readonly coming: Coming;
  /** The campaign it was made for, or null outside one. */
  readonly campaign: CampaignRow | null;
}

/** The step each enrolment sends next, by its mailbox. */
export interface Upcoming {
  readonly byMailbox: ReadonlyMap<string, readonly Next[]>;
  readonly complete: boolean;
}

async function stepsByVersion(db: Database, workspaceId: Id<"ws">, rows: readonly EnrollmentRow[]) {
  const versions = new Map(
    rows.map((row) => [`${row.sequenceId}:${String(row.sequenceVersion)}`, row] as const),
  );
  const steps = await Promise.all(
    [...versions].map(
      async ([key, row]) =>
        [key, await stepsOf(db, workspaceId, row.sequenceId, row.sequenceVersion)] as const,
    ),
  );
  return new Map(steps);
}

/** Every running enrolment's next email, as the engine will ask for it. */
export async function upcoming(context: QueueContext): Promise<Upcoming> {
  const { runtime, logger, workspaceId } = context;
  const workspace = runtime.db.forWorkspace(workspaceId);
  const [rows, window] = await Promise.all([
    workspace.select(enrollments, {
      where: eq(enrollments.status, "active"),
      orderBy: [asc(enrollments.id)],
      limit: SEND_QUEUE_MAX,
    }),
    sendWindowOf(runtime, logger, workspaceId),
  ]);
  const [steps, campaignRows] = await Promise.all([
    stepsByVersion(runtime.db, workspaceId, rows),
    campaignsOfSequences(runtime.db, workspaceId, rows),
  ]);
  const byMailbox = new Map<string, Next[]>();
  for (const row of rows) {
    const campaign = campaignThatMade(campaignRows, row);
    if (campaignHolds(campaign)) continue;
    const [step, ...later] = (
      steps.get(`${row.sequenceId}:${String(row.sequenceVersion)}`) ?? []
    ).slice(row.stepsSent);
    if (step === undefined) continue;
    const coming = {
      key: `${row.id}:${String(step.position)}`,
      turn: turnOf(row, step, window),
      from: dueAt(row, step),
      then: later.map(delayOf),
    };
    // Due only after its campaign's last day: it never leaves (CR-260).
    if (campaignEnded(campaign, Math.max(coming.from, runtime.now()), row.timeZone)) continue;
    byMailbox.set(row.mailboxId, [
      ...(byMailbox.get(row.mailboxId) ?? []),
      { row, coming, campaign },
    ]);
  }
  return { byMailbox, complete: rows.length < SEND_QUEUE_MAX };
}

/** `known` saves reading the enrolments again when the caller has them (`schedule.ts`). */
export async function waitingEmails(context: QueueContext, known?: Upcoming): Promise<Waiting> {
  const { runtime, logger, workspaceId } = context;
  const { db } = runtime;
  const now = runtime.now();
  const [next, policy, allPaused] = await Promise.all([
    known ?? upcoming(context),
    sendingPolicy(runtime, logger, workspaceId),
    sendingPaused(runtime, logger, workspaceId),
  ]);
  const ids = [...next.byMailbox.keys()];
  const addresses = await db
    .forWorkspace(workspaceId)
    .select(mailboxes, { where: inJsonList(mailboxes.id, ids) });
  const addressOf = new Map(addresses.map((row) => [row.id, row.address]));
  const lists = await Promise.all(
    [...next.byMailbox].map(async ([id, emails]): Promise<WaitingEmail[]> => {
      const mailboxId = id as Id<"mbx">;
      const stub = coordinatorFor(context.coordinators, mailboxId);
      const coming = emails.map((each) => each.coming);
      const [view, blocked] = await Promise.all([
        stub.forecast({ policy: policy.pacing, coming }),
        mailboxBlocked(runtime, logger, workspaceId, mailboxId),
      ]);
      const expected = new Map(view.emails.map((each) => [each.key, each]));
      const paused = allPaused || view.paused || blocked;
      return emails.flatMap(({ row, campaign, coming: { key, from } }) => {
        const answer = expected.get(key);
        if (from > now || answer === undefined) return [];
        return [
          {
            enrollmentId: row.id,
            sequenceId: row.sequenceId,
            campaignId: campaign?.id ?? null,
            campaignName: campaign?.name ?? null,
            name: row.name,
            email: row.address,
            timeZone: row.timeZone,
            mailboxId,
            mailboxAddress: addressOf.get(mailboxId) ?? "",
            step: row.stepsSent + 1,
            waitsFor: paused ? ("paused" as const) : answer.waitsFor,
            expectedAt: paused ? null : answer.at,
          },
        ];
      });
    }),
  );
  const last = Number.POSITIVE_INFINITY;
  const items = lists
    .flat()
    .sort((left, right) => (left.expectedAt ?? last) - (right.expectedAt ?? last));
  return { items, complete: next.complete };
}
