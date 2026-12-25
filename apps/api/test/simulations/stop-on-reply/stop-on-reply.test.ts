// T-041: the stop-on-reply simulation (F-032, AC-F032-5). Simulated
// enrolments run by the real sequence engine on local D1, R2 and the
// mailbox coordinators, sending through `send()` to the fake SMTP and IMAP
// servers of @ce/testing on a fake clock, with replies stored at random
// times. `pnpm verify` runs a short version; `pnpm --filter @ce/api
// test:simulation` runs the full 500 for the G1 gate. No real mail host is
// reached and nothing is sent.
import { createLogger } from "@ce/core/logger";
import { MS_PER_SECOND } from "@ce/core/time";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { useSend } from "../../../src/features/sequences/fixtures/sequences.ts";
import { stopOnReplyViolations, storedStepsAfterReplies } from "./invariants.ts";
import { seededRandom } from "./random.ts";
import { simulate, type ReplyModel } from "./simulation.ts";
import { storedMail } from "./stored.ts";
import { buildWorld, THREE_STEPS } from "./world.ts";

useSend();

/** The short run inside `pnpm verify`; the gate's run sets SIMULATION_ENROLLMENTS to 500. */
const SHORT_RUN = 60;
const DEFAULT_SEED = 41;
/** A generous limit: the full run makes thousands of checks against local D1. */
const FULL_RUN_TIMEOUT_MS = 1800 * MS_PER_SECOND;

const sizeSchema = z.coerce.number().int().positive();
const runSize = sizeSchema.optional().parse(Reflect.get(env, "SIMULATION_ENROLLMENTS"));
const runSeed = sizeSchema.optional().parse(Reflect.get(env, "SIMULATION_SEED"));
const ENROLLMENTS = runSize ?? SHORT_RUN;
const SEED = runSeed ?? DEFAULT_SEED;

const MODEL: ReplyModel = {
  replyRate: 0.6,
  atDueRate: 0.4,
  replyWithinDays: 9,
  outOfOfficeRate: 0.3,
  receivedRate: 0.8,
  triagedRate: 0.85,
  triageWithinDays: 2,
  horizonDays: 40,
};

describe("stop on reply", () => {
  it(
    `AC-F032-5 across ${ENROLLMENTS} simulated enrolments with replies injected at random times, no step is sent after a reply was stored`,
    async () => {
      const random = seededRandom(SEED);
      const world = await buildWorld(random, {
        enrollments: ENROLLMENTS,
        perWorkspace: 50,
        perMailbox: 4,
      });
      const result = await simulate(world, random, MODEL);
      const parties = world.enrollments.map((each) => ({ id: each.id, company: each.company }));
      const violations = stopOnReplyViolations(parties, result.replies, result.sends);

      // The run's counts, printed so gate evidence and a failing run can be read and repeated.
      const outOfOffice = result.replies.filter((reply) => reply.outOfOffice).length;
      createLogger({ correlationId: "cor_simulation" }).info("stop-on-reply simulation", {
        seed: SEED,
        enrollments: ENROLLMENTS,
        start: new Date(world.start).toISOString(),
        sends: result.sends.length,
        replies: result.replies.length - outOfOffice,
        outOfOffice,
        awayOverUntriaged: result.awayOverUntriaged,
        checks: result.checks,
        wakes: result.wakes,
        events: result.events,
        ended: result.ended,
        violations: violations.length,
      });

      // The rule, in the order things happened (the seed repeats a failing run).
      expect({ seed: SEED, violations: violations.slice(0, 10) }).toEqual({
        seed: SEED,
        violations: [],
      });

      // The same rule read from storage alone, and every send accounted for.
      const stored = await storedMail(world, result.replies);
      expect(storedStepsAfterReplies(stored.steps, stored.replies)).toEqual([]);
      expect(stored.steps).toHaveLength(result.sends.length);
      expect(stored.submissions).toBe(result.sends.length);
      const real = result.replies.filter((reply) => !reply.outOfOffice);
      expect(stored.replies).toHaveLength(real.length);
      expect(stored.away).toBe(result.replies.length - real.length);

      // Not vacuous: replies came between steps, some out-of-office replies came after a
      // reply still waiting for triage, and those who did not reply got every step.
      const replied = new Set(real.map((reply) => reply.enrollment));
      const heldMidway = real.filter((reply) => reply.stepsBefore < THREE_STEPS.length);
      expect(real.length).toBeGreaterThan(ENROLLMENTS / 4);
      expect(heldMidway.length).toBeGreaterThan(ENROLLMENTS / 10);
      expect(real.some((reply) => reply.triage === null)).toBe(true);
      expect(result.awayOverUntriaged).toBeGreaterThan(0);
      expect(result.sends.filter((each) => each.position > 1).length).toBeGreaterThan(0);
      const completed = world.enrollments.filter((each) => !replied.has(each.id));
      const sentTo = (id: string) => result.sends.filter((each) => each.enrollment === id).length;
      const silentNotFinished = completed.filter((each) => sentTo(each.id) < THREE_STEPS.length);
      const colleaguesStopped = silentNotFinished.filter((each) =>
        result.replies.some(
          (reply) =>
            reply.enrollment !== each.id &&
            world.byId.get(reply.enrollment)?.company === each.company,
        ),
      );
      // A contact who never replied (their own out-of-office reply only pauses them) misses
      // a step only because a colleague replied (out-of-office included).
      expect(silentNotFinished).toEqual(colleaguesStopped);
      expect(result.ended.completed ?? 0).toBeGreaterThan(0);
      expect(result.wakes).toBeGreaterThan(0);
    },
    FULL_RUN_TIMEOUT_MS,
  );
});
