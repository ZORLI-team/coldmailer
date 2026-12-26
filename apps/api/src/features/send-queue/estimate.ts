/**
 * How long a batch would take (CR-203), before a person approves it: the new
 * people are shared out over the campaign's mailboxes as an approval does
 * (the one with the fewest running first), and each mailbox forecasts its
 * days with them behind everyone who waits already. Nothing is stored.
 */
import { SEND_QUEUE_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import { and, countAll, enrollments, inArray, inJsonList, type Database } from "@ce/db";
import { coordinatorFor } from "../../objects/mailbox-coordinator/client.ts";
import type { ForecastInput } from "../../objects/mailbox-coordinator/index.ts";
import { CAMPAIGN_ERRORS } from "../campaigns/index.ts";
import { findCampaign } from "../campaigns/store.ts";
import { isSignedIn, usableOrNull } from "../mailboxes/guard.ts";
import { sendingPolicy } from "../send/index.ts";
import { campaignPool } from "../sequences/campaign.ts";
import { delayOf, sendWindowOf, stepsOf } from "../sequences/index.ts";
import { sendingPaused } from "../sequences/settings.ts";
import { findSequence } from "../sequences/store.ts";
import { mailboxBlocked } from "./blocked.ts";
import { upcoming, type QueueContext } from "./waiting.ts";

type Coming = ForecastInput["coming"][number];

export interface EstimateRequest {
  readonly campaignId: string;
  /** How many people would be approved. */
  readonly count: number;
  /** The time zone their send window is reckoned in, when theirs are not known. */
  readonly timeZone: string;
}

export interface Estimate {
  /** About when the first and the last of them should get their first email; null when no mailbox can send. */
  readonly firstAt: number | null;
  readonly lastAt: number | null;
  /** On how many days they would go. */
  readonly sendingDays: number;
  /** Whether the workspace paused all sending, which is why there is no time (CR-220). */
  readonly paused: boolean;
}

const NONE: Estimate = { firstAt: null, lastAt: null, sendingDays: 0, paused: false };

/** How many of `count` new people each mailbox gets: always the one with the fewest running. */
function shared(load: Map<string, number>, count: number): Map<string, number> {
  const given = new Map<string, number>();
  for (let index = 0; index < count; index += 1) {
    const [least] = [...load].sort((left, right) => left[1] - right[1]);
    if (least === undefined) break;
    load.set(least[0], least[1] + 1);
    given.set(least[0], (given.get(least[0]) ?? 0) + 1);
  }
  return given;
}

/** The campaign's mailboxes that can send, with their running and waiting enrolments. */
async function loadOf(db: Database, workspaceId: Id<"ws">, campaignId: string) {
  const pool = await campaignPool(db, workspaceId, campaignId);
  const able = await Promise.all(
    pool.map(async (id) => (await usableOrNull(db, workspaceId, id as Id<"mbx">)) ?? []),
  );
  const usable = able.flat();
  // As an approval shares them out: a signed-out mailbox only when all of them are (CR-220).
  const signedIn = usable.filter(isSignedIn);
  const ids = (signedIn.length > 0 ? signedIn : usable).map((mailbox) => mailbox.id);
  const counted = await db.forWorkspace(workspaceId).aggregate(
    enrollments,
    { mailboxId: enrollments.mailboxId, running: countAll },
    {
      where: and(
        inJsonList(enrollments.mailboxId, ids),
        inArray(enrollments.status, ["active", "paused"]),
      ),
      groupBy: [enrollments.mailboxId],
    },
  );
  const running = new Map(counted.map((row) => [row.mailboxId, row.running]));
  return new Map(ids.map((id) => [id, running.get(id) ?? 0]));
}

/** The steps a new enrolment runs: the sequence's current version. */
async function stepsToSend(db: Database, workspaceId: Id<"ws">, sequenceId: string) {
  const sequence = await findSequence(db, workspaceId, sequenceId);
  return sequence === null ? [] : await stepsOf(db, workspaceId, sequence.id, sequence.version);
}

function summary(times: readonly number[], timeZone: string): Estimate {
  if (times.length === 0) return NONE;
  const day = new Intl.DateTimeFormat("en-CA", { timeZone });
  return {
    firstAt: Math.min(...times),
    lastAt: Math.max(...times),
    sendingDays: new Set(times.map((at) => day.format(at))).size,
    paused: false,
  };
}

export async function estimate(context: QueueContext, request: EstimateRequest): Promise<Estimate> {
  const { runtime, logger, workspaceId } = context;
  const { db } = runtime;
  const campaign = await findCampaign(db, workspaceId, request.campaignId);
  if (campaign === null) throw new AppError(CAMPAIGN_ERRORS.notFound);
  if (await sendingPaused(runtime, logger, workspaceId)) return { ...NONE, paused: true };
  const [load, running, policy, window, steps] = await Promise.all([
    loadOf(db, workspaceId, campaign.id),
    upcoming(context),
    sendingPolicy(runtime, logger, workspaceId),
    sendWindowOf(runtime, logger, workspaceId),
    stepsToSend(db, workspaceId, campaign.sequenceId),
  ]);
  const now = runtime.now();
  const [first, ...later] = steps;
  if (first === undefined) return NONE;
  const from = now + delayOf(first);
  const fresh: Omit<Coming, "key"> = {
    turn: { followUp: false, since: now, timeZone: request.timeZone, window },
    from,
    then: later.map(delayOf),
  };
  const times = await Promise.all(
    [...shared(load, Math.min(request.count, SEND_QUEUE_MAX))].map(async ([id, count]) => {
      const mailboxId = id as Id<"mbx">;
      // An approval may still pick it, and its people wait until it can send: no time to give.
      if (await mailboxBlocked(runtime, logger, workspaceId, mailboxId)) return [];
      const added = Array.from({ length: count }, (_, index) => ({
        ...fresh,
        // Their first email may be due only days from now; its time is still wanted (CR-220).
        wanted: true,
        key: `new:${String(index)}`,
      }));
      const already = (running.byMailbox.get(mailboxId) ?? []).map((each) => each.coming);
      const view = await coordinatorFor(context.coordinators, mailboxId).forecast({
        policy: policy.pacing,
        coming: [...already, ...added],
      });
      return view.paused
        ? []
        : view.emails.filter((each) => each.key.startsWith("new:")).map((each) => each.at);
    }),
  );
  return summary(times.flat(), request.timeZone);
}
