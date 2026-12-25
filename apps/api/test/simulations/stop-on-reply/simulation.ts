/**
 * The stop-on-reply simulation (AC-F032-5, T-041). Every enrolment's
 * Workflow is driven as `SequenceWorkflow` drives it: each check is
 * `checkEnrollment` with the Workflow's check count, each wait ends at its
 * timeout or when a handler wakes the enrolment. Replies are stored at random
 * times after an enrolment's first email (some exactly when its next step
 * falls due), as the inbound sync stores them; their `message.received` and
 * `triage.completed` events reach the sequence handlers after random delays,
 * or never (a sync that has not caught up; triage waiting for a person). One
 * timeline in time order runs it all on the fake clock, one event at a time.
 * Triage stores its row (`triage_results`) as triage does: decided when its
 * event is handled, waiting for a person when it never is. Some contacts also
 * send an out-of-office auto-reply at a random time, which triage always
 * labels `out_of_office` (a pause, not a stop), sometimes after an earlier
 * reply holding the same enrolment that still waits for a person.
 */
import type { Id } from "@ce/core/ids";
import { checkEnrollment } from "../../../src/features/sequences/engine.ts";
import type { SequenceDeps } from "../../../src/features/sequences/deps.ts";
import {
  clock,
  db,
  eventOf,
  handle,
  logger,
  replyTo,
  runtime,
} from "../../../src/features/sequences/fixtures/sequences.ts";
import { replyHolder, triageApplier } from "../../../src/features/sequences/handlers.ts";
import { MS_PER_DAY } from "../../../src/features/sequences/timing.ts";
import { findEnrollment } from "../../../src/features/sequences/store.ts";
import { sendContext } from "../../../src/features/send/fixtures/send.ts";
import { send } from "../../../src/features/send/send.ts";
import { INTENT_TABLE, type TriageIntent } from "../../../src/features/triage/intents.ts";
import type { SimReply, SimSend } from "./invariants.ts";
import { timeline } from "./queue.ts";
import { storeTriage, triage, type TriagedReply } from "./triage-rows.ts";
import type { Random } from "./random.ts";
import { withSeededSpacing } from "./spacing.ts";
import type { SimEnrollment, World } from "./world.ts";

const MS_PER_MINUTE = 60_000;

/** The intents of a person's reply: each stops the contact or the company. */
const REPLY_INTENTS: readonly TriageIntent[] = [
  "interested",
  "meeting_request",
  "question",
  "objection",
  "not_now",
  "not_interested",
  "referral",
  "wrong_person",
  "unsubscribe",
];

export interface ReplyModel {
  /** The share of contacts who reply to the first email or a follow-up. */
  readonly replyRate: number;
  /** The share of replies stored exactly when the next step falls due. */
  readonly atDueRate: number;
  /** Replies at a uniform random time up to this many days after the first email. */
  readonly replyWithinDays: number;
  /** The share of contacts who also send an out-of-office auto-reply in that time. */
  readonly outOfOfficeRate: number;
  /** The share of replies whose `message.received` reaches the handlers. */
  readonly receivedRate: number;
  /** The share of replies triage decides (the rest wait for a person). */
  readonly triagedRate: number;
  /** The latest the triage of a reply lands, in days. */
  readonly triageWithinDays: number;
  /** No event later than this many days after the start runs. */
  readonly horizonDays: number;
}

export interface ReplyRecord extends SimReply {
  readonly messageId: Id<"msg">;
  readonly threadId: Id<"thr">;
  readonly storedAt: number;
  /** Steps sent to the enrolment before its contact replied. */
  readonly stepsBefore: number;
  triage: { order: number; actions: readonly string[] } | null;
  readonly outOfOffice: boolean;
}

type SimEvent =
  | { readonly kind: "check"; readonly enrollment: SimEnrollment; readonly version: number }
  | { readonly kind: "reply"; readonly enrollment: SimEnrollment }
  | { readonly kind: "away"; readonly enrollment: SimEnrollment }
  | { readonly kind: "received"; readonly reply: ReplyRecord }
  | { readonly kind: "triage"; readonly reply: ReplyRecord; readonly intent: TriageIntent };

export interface SimulationResult {
  readonly sends: readonly SimSend[];
  readonly replies: readonly ReplyRecord[];
  readonly ended: Readonly<Record<string, number>>;
  readonly checks: number;
  readonly wakes: number;
  readonly events: number;
  /** Out-of-office replies triaged while an earlier reply holding the same enrolment was not. */
  readonly awayOverUntriaged: number;
}

export async function simulate(
  world: World,
  random: Random,
  model: ReplyModel,
): Promise<SimulationResult> {
  const queue = timeline<SimEvent>(random);
  const sends: SimSend[] = [];
  const replies: ReplyRecord[] = [];
  const replied = new Set<string>();
  const sentCount = new Map<string, number>();
  const replyAtDue = new Set<string>();
  const ended: Record<string, number> = {};
  let order = 0;
  let checks = 0;
  let wakes = 0;
  let awayOverUntriaged = 0;

  const scheduleCheck = (enrollment: SimEnrollment, at: number) => {
    queue.push(at, { kind: "check", enrollment, version: enrollment.version });
    if (at > clock.now() && replyAtDue.delete(enrollment.id))
      queue.push(at, { kind: "reply", enrollment });
  };

  const planReply = (enrollment: SimEnrollment) => {
    if (random.chance(model.outOfOfficeRate)) {
      const within = Math.floor(random.next() * model.replyWithinDays * MS_PER_DAY);
      queue.push(clock.now() + within, { kind: "away", enrollment });
    }
    if (!random.chance(model.replyRate)) return;
    if (random.chance(model.atDueRate)) replyAtDue.add(enrollment.id);
    else {
      const within = Math.floor(random.next() * model.replyWithinDays * MS_PER_DAY);
      queue.push(clock.now() + within, { kind: "reply", enrollment });
    }
  };

  const deps: SequenceDeps = {
    runtime: () => Promise.resolve(runtime()),
    runs: () =>
      Promise.resolve({
        start: () => Promise.resolve(),
        wake(enrollmentId: Id<"enr">) {
          const enrollment = world.byId.get(enrollmentId);
          if (enrollment !== undefined && !enrollment.done) {
            wakes += 1;
            enrollment.version += 1;
            scheduleCheck(enrollment, clock.now());
          }
          return Promise.resolve();
        },
      }),
  };
  const enrollmentOf = (reply: ReplyRecord): SimEnrollment => {
    const enrollment = world.byId.get(reply.enrollment);
    if (enrollment === undefined) throw new Error("a simulated reply has no enrolment");
    return enrollment;
  };
  const triaged = (reply: ReplyRecord): TriagedReply => {
    const enrollment = enrollmentOf(reply);
    return {
      workspaceId: enrollment.workspaceId,
      mailboxId: enrollment.mailbox.mailboxId,
      messageId: reply.messageId,
      threadId: reply.threadId,
    };
  };
  /** Stores a reply from the enrolment's contact in its thread, as the inbound sync does. */
  const storeReply = async (enrollment: SimEnrollment, outOfOffice: boolean) => {
    const row = await findEnrollment(db(), enrollment.workspaceId, enrollment.id);
    if (row === null) throw new Error("a simulated enrolment is gone");
    const ids = await replyTo(row);
    const reply: ReplyRecord = {
      enrollment: enrollment.id,
      ...ids,
      storedOrder: order,
      storedAt: clock.now(),
      stepsBefore: sentCount.get(enrollment.id) ?? 0,
      triage: null,
      outOfOffice,
    };
    replies.push(reply);
    if (random.chance(model.receivedRate))
      queue.push(clock.now() + random.int(0, 30 * MS_PER_MINUTE), { kind: "received", reply });
    return reply;
  };
  /** Whether a reply stored before `reply`, from its contact or company, is still untriaged. */
  const earlierUntriaged = (reply: ReplyRecord) => {
    const company = enrollmentOf(reply).company;
    return replies.some(
      (other) =>
        other.storedOrder < reply.storedOrder &&
        other.triage === null &&
        (other.enrollment === reply.enrollment ||
          (company !== null && enrollmentOf(other).company === company)),
    );
  };
  const holder = replyHolder(deps);
  const applier = triageApplier(deps);
  const context = {
    runtime: runtime(),
    logger,
    correlationId: "cor_simulation",
    // Replies are stored directly here: no sync runs that could note its reads (CR-190).
    inboxGate: () => Promise.resolve(true),
    async send(message: Parameters<typeof send>[1]) {
      const outcome = await send(sendContext(), message);
      if (outcome.outcome === "sent") {
        const [enrollmentId = "", position = "0"] = message.idempotencyKey.split(":");
        sends.push({ enrollment: enrollmentId, position: Number(position), order });
        sentCount.set(enrollmentId, (sentCount.get(enrollmentId) ?? 0) + 1);
        const enrollment = world.byId.get(enrollmentId);
        if (enrollment !== undefined && position === "1") planReply(enrollment);
      }
      return outcome;
    },
  };

  const run = async (event: SimEvent) => {
    switch (event.kind) {
      case "check": {
        const { enrollment } = event;
        if (enrollment.done || event.version !== enrollment.version) return;
        enrollment.checks += 1;
        checks += 1;
        const result = await checkEnrollment(
          context,
          { workspaceId: enrollment.workspaceId, enrollmentId: enrollment.id },
          enrollment.checks,
        );
        if (result.done) {
          enrollment.done = true;
          ended[result.status] = (ended[result.status] ?? 0) + 1;
        } else scheduleCheck(enrollment, clock.now() + result.waitMs);
        return;
      }
      case "reply": {
        const { enrollment } = event;
        if (replied.has(enrollment.id)) return;
        replied.add(enrollment.id);
        const reply = await storeReply(enrollment, false);
        if (random.chance(model.triagedRate)) {
          const delay = random.int(MS_PER_MINUTE, model.triageWithinDays * MS_PER_DAY);
          const intent = random.pick(REPLY_INTENTS);
          queue.push(clock.now() + delay, { kind: "triage", reply, intent });
        } else await storeTriage(triaged(reply), null);
        return;
      }
      case "away": {
        const reply = await storeReply(event.enrollment, true);
        const delay = random.int(MS_PER_MINUTE, model.triageWithinDays * MS_PER_DAY);
        queue.push(clock.now() + delay, { kind: "triage", reply, intent: "out_of_office" });
        return;
      }
      case "received": {
        const { reply } = event;
        const enrollment = enrollmentOf(reply);
        const outcome = await handle(
          holder,
          eventOf("message.received", enrollment.workspaceId, {
            messageId: reply.messageId,
            threadId: reply.threadId,
            mailboxId: enrollment.mailbox.mailboxId,
            direction: "inbound",
          }),
        );
        if (outcome.kind !== "processed") throw new Error(`a handler answered ${outcome.kind}`);
        return;
      }
      case "triage": {
        const { reply } = event;
        if (reply.outOfOffice && earlierUntriaged(reply)) awayOverUntriaged += 1;
        const outcome = await triage(applier, triaged(reply), event.intent);
        if (outcome.kind !== "processed") throw new Error(`a handler answered ${outcome.kind}`);
        reply.triage = { order, actions: INTENT_TABLE[event.intent].actions };
        return;
      }
    }
  };

  let events = 0;
  // The send spacing comes from the seed too, so one seed gives one run.
  await withSeededSpacing(random, async () => {
    for (const enrollment of world.enrollments) scheduleCheck(enrollment, world.start);
    const end = world.start + model.horizonDays * MS_PER_DAY;
    for (let next = queue.pop(); next !== null && next.at <= end; next = queue.pop()) {
      if (next.at > clock.now()) clock.set(next.at);
      order += 1;
      events += 1;
      await run(next.event);
    }
  });
  return { sends, replies, ended, checks, wakes, events, awayOverUntriaged };
}
