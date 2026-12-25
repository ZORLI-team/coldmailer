/**
 * The simulated world: provisioned workspaces, each with a three-step
 * sequence and SMTP mailboxes on passing domains (the fake mail servers of
 * @ce/testing), and prospects in companies of one to three colleagues, in
 * several time zones, all enrolled at the start (as a campaign enrols its
 * list). Local D1 and the mailbox coordinators; fake values only.
 */
import type { Id } from "@ce/core/ids";
import { DAYS_PER_WEEK, HOURS_PER_DAY, MS_PER_HOUR } from "@ce/core/time";
import type { StepInput } from "../../../src/features/sequences/definitions.ts";
import {
  clock,
  enrolled,
  moveToMonday,
  provisionedWorkspace,
  recordingRuns,
  sequenceIn,
  smtpMailbox,
  type TestMailbox,
} from "../../../src/features/sequences/fixtures/sequences.ts";
import { companyDomainOf } from "../../../src/features/sequences/company.ts";
import type { Random } from "./random.ts";

export const THREE_STEPS: readonly StepInput[] = [
  {
    delayDays: 0,
    subject: "{{company}} supplier payments",
    body: "Hi {{first_name}},\n\nSaw {{company}} moved supplier payments to weekly runs.\n\nWorth a short call?",
  },
  { delayDays: 2, subject: null, body: "Hi {{first_name}}, a quick nudge on my note below." },
  { delayDays: 4, subject: null, body: "Hi {{first_name}}, closing the loop on this one." },
];

const TIME_ZONES = [
  "UTC",
  "America/New_York",
  "America/Los_Angeles",
  "Europe/Berlin",
  "Asia/Tokyo",
  "Australia/Sydney",
] as const;
const NAMES = ["ana", "ben", "chen", "dara", "eli", "fay"] as const;
const COMPANY_SIZE_MAX = 3;

export interface WorldOptions {
  readonly enrollments: number;
  /** Enrolments per workspace. */
  readonly perWorkspace: number;
  /** Enrolments per mailbox (each mailbox starts on the ramp's first day). */
  readonly perMailbox: number;
}

export interface SimEnrollment {
  readonly id: Id<"enr">;
  readonly workspaceId: Id<"ws">;
  readonly mailbox: TestMailbox;
  readonly address: string;
  readonly company: string | null;
  checks: number;
  /** Bumped by every wake: a wait scheduled before it is dropped. */
  version: number;
  done: boolean;
}

export interface World {
  readonly start: number;
  readonly enrollments: readonly SimEnrollment[];
  readonly byId: ReadonlyMap<string, SimEnrollment>;
  readonly mailboxes: readonly TestMailbox[];
}

/** Prospects in companies of one to three colleagues, `count` in all. */
function prospects(random: Random, workspace: number, count: number): string[] {
  const addresses: string[] = [];
  for (let company = 0; addresses.length < count; company += 1) {
    const domain = `co-${workspace}-${company}-${crypto.randomUUID().slice(0, 6)}.example`;
    const size = Math.min(random.int(1, COMPANY_SIZE_MAX), count - addresses.length);
    for (let person = 0; person < size; person += 1)
      addresses.push(`${NAMES[person] ?? "pat"}@${domain}`);
  }
  return addresses;
}

export async function buildWorld(random: Random, options: WorldOptions): Promise<World> {
  // A random hour of a random weekday: some first emails wait for a window or a weekend.
  moveToMonday(0);
  clock.advance(random.int(0, DAYS_PER_WEEK * HOURS_PER_DAY - 1) * MS_PER_HOUR);
  const enrollments: SimEnrollment[] = [];
  const allMailboxes: TestMailbox[] = [];
  const workspaces = Math.ceil(options.enrollments / options.perWorkspace);
  for (let w = 0; w < workspaces; w += 1) {
    const count = Math.min(options.perWorkspace, options.enrollments - w * options.perWorkspace);
    const { workspaceId } = await provisionedWorkspace();
    const sequenceId = await sequenceIn(workspaceId, THREE_STEPS);
    const mailboxes: TestMailbox[] = [];
    for (let m = 0; m < Math.ceil(count / options.perMailbox); m += 1)
      mailboxes.push(await smtpMailbox(workspaceId));
    allMailboxes.push(...mailboxes);
    for (const address of prospects(random, w, count)) {
      const mailbox = random.pick(mailboxes);
      const row = await enrolled(
        mailbox,
        sequenceId,
        address,
        { timeZone: random.pick(TIME_ZONES) },
        // The simulation drives the Workflows itself: starting one is only recorded.
        recordingRuns(),
      );
      enrollments.push({
        id: row.id as Id<"enr">,
        workspaceId,
        mailbox,
        address,
        company: companyDomainOf(address),
        checks: 0,
        version: 0,
        done: false,
      });
    }
  }
  // Every enrolment exists before the first check: the simulation starts now.
  return {
    start: clock.now(),
    enrollments,
    byId: new Map(enrollments.map((each) => [each.id, each])),
    mailboxes: allMailboxes,
  };
}
