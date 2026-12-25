/**
 * The sequence engine's Workers test harness, on the send interface's (local
 * D1 with the migrations, a fake clock far ahead of real time, recording
 * queues, the fake SMTP and IMAP servers from @ce/testing, mailboxes on a
 * passing sending domain, provisioned workspaces): sequences and enrolments
 * made as the routes make them, a recording stand-in for the Workflows, the
 * engine's checks driven by the fake clock as the Workflow would drive them,
 * and replies stored as the inbound sync stores them. Fake values only; no
 * real mail host is reached.
 */
import { newId, type Id } from "@ce/core/ids";
import type { EnrollmentValues } from "@ce/db";
import { env } from "cloudflare:workers";
import { runSequence } from "../../../workflows/sequence/run.ts";
import { send } from "../../send/send.ts";
import { runtime } from "../../../objects/mailbox-coordinator/fixtures/coordinator.ts";
import {
  clock,
  db,
  queues,
  sendContext,
  smtpMailbox,
  type TestMailbox,
} from "../../send/fixtures/send.ts";
import { createSequence, type StepInput } from "../definitions.ts";
import type { SequenceDeps } from "../deps.ts";
import { enrol, type EnrolRequest } from "../enrol.ts";
import { checkEnrollment, type CheckResult, type EngineContext } from "../engine.ts";
import type { SequenceRunParams, SequenceRuns } from "../runs.ts";
import type { EnrollmentRow } from "../store.ts";
import { complianceFooterFor } from "./footer.ts";
import { logger } from "./records.ts";
import { MS_PER_DAY } from "../timing.ts";

export { clock, db, queues, runtime, smtpMailbox, type TestMailbox };
export { provisionedWorkspace, servers, useSend, API_BASE } from "../../send/fixtures/send.ts";

export const MS_PER_HOUR = 3_600_000;

/** The Monday at `hour` UTC on or after the clock's day, moved to; never back in time. */
export function moveToMonday(hour: number): number {
  const now = clock.now();
  const midnight = Math.floor(now / MS_PER_DAY) * MS_PER_DAY;
  const weekday = new Date(midnight).getUTCDay();
  const days = (8 - weekday) % 7 || 7;
  const at = midnight + days * MS_PER_DAY + hour * MS_PER_HOUR;
  clock.set(at);
  return at;
}

/** A recording stand-in for the enrolments' Workflows. */
export function recordingRuns() {
  const started: SequenceRunParams[] = [];
  const woken: string[] = [];
  const runs: SequenceRuns & { started: SequenceRunParams[]; woken: string[]; failing: boolean } = {
    started,
    woken,
    failing: false,
    start(params) {
      if (runs.failing) return Promise.reject(new Error("Workflows are not answering"));
      started.push(params);
      return Promise.resolve();
    },
    wake(enrollmentId) {
      woken.push(enrollmentId);
      return Promise.resolve();
    },
  };
  return runs;
}

/** Handler dependencies on the harness's runtime and a recording stand-in for the Workflows. */
export function handlerDeps(runs = recordingRuns()): SequenceDeps & { runs$: typeof runs } {
  return {
    runtime: () => Promise.resolve(runtime()),
    runs: () => Promise.resolve(runs),
    runs$: runs,
  };
}

export const TWO_STEPS: readonly StepInput[] = [
  {
    delayDays: 0,
    subject: "{{company}} supplier payments",
    body: "Hi {{first_name}},\n\nSaw {{company}} moved supplier payments to weekly runs.\n\nWorth a short call?",
  },
  { delayDays: 3, subject: null, body: "Hi {{first_name}}, a quick nudge on my note below." },
];

export async function sequenceIn(
  workspaceId: Id<"ws">,
  steps: readonly StepInput[] = TWO_STEPS,
): Promise<Id<"seq">> {
  const created = await createSequence(
    runtime(),
    workspaceId,
    { name: "Supplier payments", steps },
    "usr_owner",
  );
  return created.sequence.id as Id<"seq">;
}

/** A unique prospect at a company domain (or the domain given). */
export function prospectAt(
  domain = `northwind-${crypto.randomUUID().slice(0, 8)}.example`,
  name = "priya",
) {
  return `${name}@${domain}`;
}

const VALUES: EnrollmentValues = { data: { company: "Northwind", first_name: "Priya" }, ai: {} };

/**
 * Enrols `address` as the owner would, with recording Workflows; the
 * workspace's compliance footer is saved first, since no step goes without one.
 */
export async function enrolled(
  mailbox: TestMailbox,
  sequenceId: Id<"seq">,
  address: string = prospectAt(),
  overrides: Partial<EnrolRequest> = {},
  runs = recordingRuns(),
): Promise<EnrollmentRow> {
  await complianceFooterFor(mailbox.workspaceId);
  return await enrol(
    {
      runtime: runtime(),
      logger,
      runs,
      baseUrl: "https://api.zorli.example",
      correlationId: newId("cor"),
      userId: "usr_owner",
    },
    mailbox.workspaceId,
    {
      sequenceId,
      mailboxId: mailbox.mailboxId,
      address,
      name: "Priya Shah",
      timeZone: "UTC",
      values: VALUES,
      ...overrides,
    },
  );
}

export function engineContext(correlationId: string = newId("cor")): EngineContext {
  return {
    runtime: runtime(),
    logger,
    send: (message) => send(sendContext(), message),
    correlationId,
    // No sync runs under the fake clock; held.test.ts asks the real gate (CR-191).
    inboxGate: () => Promise.resolve(true),
  };
}

export function paramsOf(row: EnrollmentRow) {
  return { workspaceId: row.workspaceId as Id<"ws">, enrollmentId: row.id as Id<"enr"> };
}

/** One check of the enrolment, as its Workflow makes it. */
export async function check(row: EnrollmentRow, count = 1): Promise<CheckResult> {
  return await checkEnrollment(engineContext(), paramsOf(row), count);
}

/**
 * Drives the enrolment as its Workflow would, the fake clock standing in for
 * each wait, until it is done or `until` says stop (before a check).
 */
export async function drive(
  row: EnrollmentRow,
  options: { until?: () => boolean | Promise<boolean>; maxChecks?: number } = {},
) {
  const context = engineContext();
  let checks = 0;
  const stop = new Error("stopped by the test");
  try {
    return await runSequence(
      {
        async check(_name, run) {
          checks += 1;
          if (
            (options.maxChecks !== undefined && checks > options.maxChecks) ||
            (await options.until?.())
          )
            throw stop;
          return await run();
        },
        wait(_name, ms) {
          clock.advance(ms);
          return Promise.resolve();
        },
      },
      (count) => checkEnrollment(context, paramsOf(row), count),
    );
  } catch (error) {
    if (error === stop) return { status: "running", checks: checks - 1 };
    throw error;
  }
}

export {
  enrollmentEvents,
  enrollmentNow,
  enrollmentsOf,
  eventOf,
  handle,
  logger,
  logs,
  replyTo,
  storeReply,
  threadOf,
} from "./records.ts";
export { env };
