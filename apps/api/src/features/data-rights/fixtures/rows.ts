/**
 * The rows a seeded person has besides their contact and thread (see
 * `people.ts`): their reply draft with its version, approval, reminder and
 * an approved answer, tracked links and a labelled open (`mailRows`); their
 * enrolment with its instance address row and results, an angle and its
 * review, evidence quoting them and a webhook delivery naming their thread
 * (`outreachRows`). Fake values only.
 */
import { newId, type Id } from "@ce/core/ids";
import {
  meetings,
  angleReviews,
  angles,
  approvedAnswers,
  draftApprovals,
  draftReminders,
  drafts,
  draftVersions,
  enrollments,
  evidence,
  resultCounts,
  resultDrafts,
  resultEnrollments,
  resultSends,
  sequenceAddresses,
  trackedLinks,
  trackingEvents,
  webhookDeliveries,
  webhookRetries,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { addressHashOf } from "../../suppression/index.ts";

export const MAILBOX = { id: newId("mbx"), address: "sam@invoicebot.example" };
export const T0 = Date.UTC(2100, 0, 4, 9);

export interface RowContext {
  readonly workspaceId: Id<"ws">;
  readonly repository: ScopedRepository;
  readonly instance: ScopedRepository;
  readonly company: { readonly companyId: Id<"co">; readonly domain: string };
  readonly person: { readonly name: string; readonly local: string; readonly email: string };
  readonly contactId: Id<"ct">;
  readonly thread: { readonly threadId: Id<"thr"> };
  readonly outbound: Id<"msg">;
  readonly inbound: Id<"msg">;
  readonly draftId: Id<"drf">;
  readonly enrollmentId: Id<"enr">;
  readonly deliveryId: Id<"dlv">;
  readonly runId: string;
  /** How many evidence rows the company has, so the new one takes the next rank. */
  readonly evidenceRank: number;
}

export function mailRows(context: RowContext): ScopedQuery<unknown>[] {
  const { repository, instance, workspaceId, company, person, thread, outbound, inbound, draftId } =
    context;
  const { name, local } = person;
  return [
    repository.insert(drafts, {
      id: draftId,
      threadId: thread.threadId,
      mailboxId: MAILBOX.id,
      messageId: inbound,
      basisAt: T0,
      contactId: null,
      companyId: company.companyId,
      intent: "interested",
      replyMode: "full",
      status: "needs_approval",
      statusReason: null,
      version: 1,
      failedChecks: [],
      outdatedAt: null,
    }),
    repository.insert(draftVersions, {
      draftId,
      version: 1,
      attempt: 1,
      status: "passed",
      body: `Thanks ${name}, it is $40 a month.`,
      details: {
        language: "en",
        nextStep: "call",
        questions: [],
        claims: [],
        unanswerable: [],
        sources: {},
      },
      failedChecks: [],
      trims: [],
      instruction: null,
      provider: "workers-ai",
      model: "test",
      promptVersion: "drafting.reply.v1",
      requestedBy: "system",
    }),
    repository.insert(draftApprovals, {
      id: newId("evt"),
      draftId,
      threadId: thread.threadId,
      mailboxId: MAILBOX.id,
      version: 1,
      draftedVersion: 1,
      edited: false,
      diff: [],
      state: "pending",
      approvedBy: "test",
      approvedAt: T0,
      sendAt: T0,
    }),
    instance.insert(draftReminders, {
      draftId,
      draftWorkspaceId: workspaceId,
      waitingSince: T0,
      remindAt: T0,
      escalateAt: null,
      dueAt: T0,
    }),
    repository.insert(approvedAnswers, {
      offerId: newId("ofr"),
      number: 1,
      question: "What does it cost?",
      answer: "$40 a month.",
      draftId,
      savedBy: "test",
    }),
    repository.insert(trackedLinks, {
      messageId: outbound,
      position: 1,
      url: `https://invoicebot.example/?for=${local}`,
    }),
    repository.insert(trackingEvents, {
      id: newId("evt"),
      messageId: outbound,
      kind: "open",
      linkPosition: null,
      method: "GET",
      ipPrefix: "192.0.2.0/24",
      userAgent: "Mozilla/5.0",
      country: "US",
      asn: 64500,
      occurredAt: T0,
      label: "person",
      labelReason: "browser",
      signalsVersion: 1,
      expiresAt: T0 + 86_400_000,
    }),
  ];
}

export async function outreachRows(context: RowContext): Promise<ScopedQuery<unknown>[]> {
  const { repository, instance, workspaceId, company, person, thread, outbound, contactId } =
    context;
  const { enrollmentId, deliveryId, runId } = context;
  const { name, local, email } = person;
  const hash = await addressHashOf(email);
  return [
    repository.insert(enrollments, {
      id: enrollmentId,
      sequenceId: newId("seq"),
      sequenceVersion: 1,
      mailboxId: MAILBOX.id,
      address: email,
      addressHash: hash,
      name,
      companyDomain: company.domain,
      contactId,
      companyId: company.companyId,
      timeZone: "UTC",
      values: { data: { first_name: local }, ai: {} },
      status: "paused",
      pauseReason: "reply",
      stepsSent: 1,
      firstMessageId: outbound,
      threadSubject: "Invoices",
      rfcMessageIds: [],
      repliesSeenAt: T0,
      sendAttempts: 0,
      enrolledBy: "test",
    }),
    instance.insert(sequenceAddresses, {
      addressHash: hash,
      enrollmentWorkspaceId: workspaceId,
      enrollmentId,
    }),
    repository.insert(resultEnrollments, {
      enrollmentId,
      sequenceId: newId("seq"),
      contactId,
      companyId: company.companyId,
      threadId: thread.threadId,
      replied: true,
      positive: true,
      unsubscribed: false,
      enrolledAt: T0,
      subjectKey: `${name}, a question`.toLowerCase(),
      subjectLabel: `${name}, a question`,
    }),
    repository.insert(resultCounts, {
      campaign: "*",
      day: new Date(T0).toISOString().slice(0, "YYYY-MM-DD".length),
      dimension: "subject",
      key: `${name}, a question`.toLowerCase(),
      label: `${name}, a question`,
      sent: 1,
      contacted: 1,
      replied: 1,
      positive: 1,
      unsubscribed: 0,
      drafts: 0,
      unedited: 0,
    }),
    repository.insert(resultSends, {
      messageId: outbound,
      enrollmentId,
      position: 1,
      mailboxId: MAILBOX.id,
      domain: "invoicebot.example",
      sentAt: T0,
    }),
    repository.insert(resultDrafts, {
      key: `${contactId}:${runId}`,
      kind: "first_email",
      modelKey: "workers-ai/test",
      edited: false,
      enrollmentId,
      at: T0,
    }),
    repository.insert(angles, {
      contactId,
      companyId: company.companyId,
      runId,
      personaId: newId("prs"),
      personaVersion: 1,
      status: "ready",
      template: { subject: "Invoices", body: "Hi {{first_name}}" },
      slots: {},
      claims: [],
      failedChecks: [],
      attempts: 1,
      writtenAt: T0,
    }),
    repository.insert(angleReviews, {
      contactId,
      runId,
      companyId: company.companyId,
      personaId: newId("prs"),
      personaVersion: 1,
      decision: "approved",
      edited: false,
      enrollmentId,
      reviewedBy: "test",
      reviewedAt: T0,
    }),
    repository.insert(meetings, {
      id: newId("mtg"),
      connectionId: newId("bkc"),
      provider: "calcom",
      externalId: `booking-${contactId}`,
      address: email,
      contactId,
      companyId: company.companyId,
      startsAt: T0,
      status: "booked",
      bookedAt: T0,
    }),
    repository.insert(evidence, {
      companyId: company.companyId,
      run: 1,
      rank: 1 + context.evidenceRank,
      sourceUrl: `https://${company.domain}/team`,
      pageTitle: "Team",
      snippet: `${name} leads finance at Acme.`,
      supports: "signals",
      capturedAt: T0,
      pageHash: "1".repeat(64),
    }),
    repository.insert(webhookDeliveries, {
      id: deliveryId,
      endpointId: newId("whk"),
      eventId: newId("evt"),
      eventType: "triage.completed",
      body: JSON.stringify({ type: "triage.completed", payload: { threadId: thread.threadId } }),
      status: "retrying",
      attempts: 1,
      giveUpAt: T0 + 86_400_000,
    }),
    instance.insert(webhookRetries, { deliveryId, deliveryWorkspaceId: workspaceId, dueAt: T0 }),
  ];
}
