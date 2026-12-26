/**
 * The demo's sequence (T-040): "Agency finance leads", the InvoiceBot
 * outreach of design/screens/Sequence.dc.html, at version 2 (version 1 is
 * kept, as an edit keeps it), and seven enrolments in the states the engine
 * gives them: running at different steps, held by a reply, paused for an
 * out-of-office until a date, stopped by a reply, and completed. Its
 * enrolments send from the demo's mailbox; no Workflow runs for them, so
 * nothing is ever sent. Each enrolment's address is also named by its hash
 * instance-wide, as enrolling does, so a suppression finds it. Rewritten on
 * every seed.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createIdFactory, type Id } from "@ce/core/ids";
import { MS_PER_DAY } from "@ce/core/time";
import {
  enrollments,
  eq,
  inArray,
  sequenceAddresses,
  sequences,
  sequenceSteps,
  type ScopedQuery,
} from "@ce/db";
import { DEMO_EPOCH } from "./build.ts";
import { DEMO_ADDRESS_HASHES, DEMO_ENROLLMENTS, type DemoEnrollment } from "./sequences-data.ts";
import type { DemoContact } from "./types.ts";
import { demoMailboxId, type DemoWriteContext, type DemoWriter } from "./writers.ts";

const NAME = "Agency finance leads";

/** The sequence's id: the same on every run. */
export function demoSequenceId(): Id<"seq"> {
  return createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(5) })("seq");
}

function enrollmentId(index: number): Id<"enr"> {
  return createIdFactory({ now: () => DEMO_EPOCH, random: (bytes) => bytes.fill(16 + index) })(
    "enr",
  );
}

interface StepContent {
  /** Days to wait after the step before (the steps' `delay_days`). */
  wait: number;
  subject: string | null;
  body: string;
}

const FIRST: StepContent = {
  wait: 0,
  subject: "Reminders for {{company}}",
  body: [
    "Hi {{first_name}},",
    "{{ai:opener}} If payment reminders are part of that, InvoiceBot can take them off the list.",
    "It sends reminders from {{ai:accounting_tool}} and stops each one the moment a client pays. {{ai:proof_point?}}",
    "Worth a 15-minute look next week?",
  ].join("\n\n"),
};

/** Version 1: the first email and one follow-up. */
const VERSION_1: readonly StepContent[] = [
  FIRST,
  {
    wait: 4,
    subject: null,
    body: "Hi {{first_name}}, did this reach the right person? Happy to send a two-minute video instead.",
  },
];

/** Version 2, the current one: four emails over two weeks. */
export const DEMO_SEQUENCE_STEPS: readonly StepContent[] = [
  FIRST,
  {
    wait: 3,
    subject: null,
    body: "Hi {{first_name}}, one more thing: {{ai:proof_point}}\n\nHow are late payers chased at {{company}} today?",
  },
  {
    wait: 4,
    subject: null,
    body: "Hi {{first_name}}, a different angle: most agencies we talk to spend {{ai:hours_saved}} a month writing reminders by hand. InvoiceBot writes and stops them for you.\n\nWould that time be better spent elsewhere?",
  },
  {
    wait: 7,
    subject: null,
    body: "Hi {{first_name}}, this is my last email about reminders. If the timing is wrong, no reply is needed.",
  },
];

function contactOf(context: DemoWriteContext, key: string): DemoContact {
  const contact = context.data.contacts.find((each) => each.email.startsWith(`${key}@`));
  // The example's own keys: a miss is a typo in this folder, caught by its tests.
  if (contact === undefined)
    throw new AppError(CORE_ERRORS.unexpected, { message: `The demo has no contact "${key}".` });
  return contact;
}

function companyOf(context: DemoWriteContext, contact: DemoContact) {
  return context.data.companies.find((company) => company.id === contact.companyId);
}

function stepRows(version: number, steps: readonly StepContent[]) {
  return steps.map((step, index) => ({
    sequenceId: demoSequenceId(),
    version,
    position: index + 1,
    delayDays: step.wait,
    subject: step.subject,
    body: step.body,
  }));
}

function enrollmentRow(context: DemoWriteContext, enrollment: DemoEnrollment, index: number) {
  const { now, target } = context;
  const contact = contactOf(context, enrollment.contact);
  const company = companyOf(context, contact);
  const address = contact.email.toLowerCase();
  const ended = enrollment.status === "stopped" || enrollment.status === "completed";
  const lastSentAt =
    enrollment.lastSentAgo === null ? null : now - enrollment.lastSentAgo * MS_PER_DAY;
  return {
    id: enrollmentId(index),
    sequenceId: demoSequenceId(),
    sequenceVersion: enrollment.version,
    mailboxId: demoMailboxId(),
    address,
    addressHash: DEMO_ADDRESS_HASHES[address] ?? "",
    name: contact.name,
    companyDomain: address.slice(address.indexOf("@") + 1),
    contactId: contact.id,
    companyId: contact.companyId,
    timeZone: enrollment.timeZone,
    values: {
      data: { first_name: contact.name.split(" ")[0] ?? null, company: company?.name ?? null },
      ai: {},
    },
    status: enrollment.status,
    pauseReason: enrollment.pauseReason,
    resumeAt: enrollment.resumesIn === undefined ? null : now + enrollment.resumesIn * MS_PER_DAY,
    stopReason: enrollment.stopReason,
    stepsSent: enrollment.stepsSent,
    lastSentAt,
    firstMessageId: null,
    threadSubject: enrollment.stepsSent > 0 ? `Reminders for ${company?.name ?? ""}` : null,
    rfcMessageIds: [],
    providerThreadId: null,
    repliesSeenAt: now,
    sendAttempts: 0,
    enrolledBy: target.ownerId,
    endedAt: ended ? (lastSentAt ?? now) : null,
  };
}

export const sequencesWriter: DemoWriter = {
  name: "sequences",
  write(context: DemoWriteContext) {
    const { db, workspaceId, target } = context;
    const workspace = db.forWorkspace(workspaceId);
    const id = demoSequenceId();
    const rows = DEMO_ENROLLMENTS.map((enrollment, index) =>
      enrollmentRow(context, enrollment, index),
    );
    const ids = rows.map((row) => row.id);
    const steps = [...stepRows(1, VERSION_1), ...stepRows(2, DEMO_SEQUENCE_STEPS)];
    const queries: ScopedQuery<unknown>[] = [
      workspace.delete(enrollments, eq(enrollments.sequenceId, id)),
      db.forInstance().delete(sequenceAddresses, inArray(sequenceAddresses.enrollmentId, ids)),
      workspace.delete(sequenceSteps, eq(sequenceSteps.sequenceId, id)),
      workspace.delete(sequences, eq(sequences.id, id)),
      workspace.insert(sequences, {
        id,
        name: NAME,
        version: 2,
        createdBy: target.ownerId,
        updatedBy: target.ownerId,
      }),
      workspace.insert(sequenceSteps, steps),
      // One insert per enrolment: D1 binds at most 100 values a statement.
      ...rows.map((row) => workspace.insert(enrollments, row)),
      db.forInstance().insert(
        sequenceAddresses,
        rows.map((row) => ({
          addressHash: row.addressHash,
          enrollmentWorkspaceId: workspaceId,
          enrollmentId: row.id,
        })),
      ),
    ];
    for (const query of queries) context.uow.add(query);
    // The sequence, its steps, its enrolments and their instance-wide rows.
    return 1 + steps.length + rows.length * 2;
  },
};
