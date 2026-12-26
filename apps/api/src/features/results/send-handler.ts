/**
 * Counting sends (F-043, T-054 steps 3 and 4), on `message.sent`: every
 * send counts toward its sending domain's daily volume; a cold email sent
 * by a sequence step (idempotency key `<enrolment>:<position>`, CR-059)
 * counts as sent for its enrolment's campaign, persona, angle and subject
 * line, its step and its mailbox; an approved reply counts toward its writer's
 * share of drafts sent without edits. Each message is counted once.
 */
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import {
  and,
  desc,
  draftApprovals,
  draftVersions,
  eq,
  mailboxes,
  messages,
  resultDrafts,
  resultEnrollments,
  resultSends,
  type Row,
  type ScopedQuery,
  type ScopedRepository,
} from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { countQueries } from "./counts.ts";
import { domainSendQueries } from "./domains.ts";
import { enrollmentFacts, firstSubject } from "./enrollment-facts.ts";
import { RESULT_HANDLERS } from "./enrollment-handlers.ts";
import { groupsOf } from "./groups.ts";
import { dayOf, draftOf, modelKeyOf, stepOf } from "./keys.ts";
import { domainOfAddress } from "../domains/model.ts";

const sentSchema = z.object({
  messageId: idSchema("msg"),
  mailboxId: idSchema("mbx"),
  purpose: z.enum(["cold", "reply"]),
  threadId: idSchema("thr").nullable(),
});

type Message = Row<typeof messages>;

async function coldQueries(
  workspace: ScopedRepository,
  message: Message,
  sending: { at: number; domain: string },
): Promise<ScopedQuery<unknown>[]> {
  const { at, domain } = sending;
  const step = stepOf(message.idempotencyKey);
  if (step === null) return [];
  const counted = await workspace.select(resultSends, {
    where: eq(resultSends.messageId, message.id),
    limit: 1,
  });
  const found = counted.length > 0 ? null : await enrollmentFacts(workspace, step.enrollmentId);
  if (found === null) return [];
  // The enrolment's first cold email counts its contact, once (CR-139), and names its subject line.
  const first = found.facts.firstSentAt === null;
  const subject = first ? await firstSubject(workspace, step.enrollmentId, message.subject) : null;
  const facts = { ...found.facts, ...subject };
  return [
    ...found.queries,
    ...(first
      ? [
          workspace.update(
            resultEnrollments,
            { firstSentAt: at, ...subject },
            eq(resultEnrollments.enrollmentId, step.enrollmentId),
          ),
        ]
      : []),
    workspace.insert(resultSends, {
      messageId: message.id,
      enrollmentId: step.enrollmentId,
      position: step.position,
      mailboxId: message.mailboxId,
      domain,
      campaignId: facts.campaignId,
      personaId: facts.personaId,
      angleKey: facts.angleKey,
      angleModel: facts.angleModel,
      whyNow: facts.whyNow,
      subjectKey: facts.subjectKey,
      sentAt: at,
    }),
    ...countQueries(
      workspace,
      { day: dayOf(at), campaignId: facts.campaignId },
      groupsOf(facts, step.position, message.mailboxId),
      { sent: 1, contacted: first ? 1 : 0 },
    ),
  ];
}

/** The campaign of a thread: the one its first cold email's enrolment belongs to. */
async function campaignOfThread(
  workspace: ScopedRepository,
  threadId: string | null,
): Promise<{ campaignId: string | null; enrollmentId: string | null }> {
  if (threadId === null) return { campaignId: null, enrollmentId: null };
  const cold = await workspace.select(messages, {
    where: and(eq(messages.threadId, threadId), eq(messages.purpose, "cold")),
    orderBy: [desc(messages.createdAt)],
    limit: 1,
  });
  const step = stepOf(cold[0]?.idempotencyKey ?? null);
  if (step === null) return { campaignId: null, enrollmentId: null };
  const found = await enrollmentFacts(workspace, step.enrollmentId);
  return { campaignId: found?.facts.campaignId ?? null, enrollmentId: step.enrollmentId };
}

async function replyQueries(
  workspace: ScopedRepository,
  message: Message,
  threadId: string | null,
  at: number,
): Promise<ScopedQuery<unknown>[]> {
  const draft = draftOf(message.idempotencyKey);
  if (draft === null || message.idempotencyKey === null) return [];
  const key = message.idempotencyKey;
  const [counted, approvals] = await Promise.all([
    workspace.select(resultDrafts, { where: eq(resultDrafts.key, key), limit: 1 }),
    workspace.select(draftApprovals, {
      where: and(
        eq(draftApprovals.draftId, draft.draftId),
        eq(draftApprovals.version, draft.version),
      ),
      orderBy: [desc(draftApprovals.approvedAt)],
      limit: 1,
    }),
  ]);
  const approval = approvals[0];
  if (counted.length > 0 || approval === undefined) return [];
  const versions = await workspace.select(draftVersions, {
    where: and(
      eq(draftVersions.draftId, draft.draftId),
      eq(draftVersions.version, approval.draftedVersion ?? draft.version),
    ),
    orderBy: [desc(draftVersions.attempt)],
    limit: 1,
  });
  const written = versions[0];
  if (written === undefined) return [];
  const modelKey = modelKeyOf(written.provider, written.model);
  const thread = await campaignOfThread(workspace, threadId);
  return [
    workspace.insert(resultDrafts, {
      key,
      kind: "reply",
      modelKey,
      edited: approval.edited,
      threadId,
      enrollmentId: thread.enrollmentId,
      mailboxId: message.mailboxId,
      campaignId: thread.campaignId,
      at,
    }),
    ...countQueries(
      workspace,
      { day: dayOf(at), campaignId: thread.campaignId },
      [{ dimension: "model", key: `reply:${modelKey}` }],
      { drafts: 1, unedited: approval.edited ? 0 : 1 },
    ),
  ];
}

export function sendCounter(): EventHandler {
  return Object.freeze({
    name: RESULT_HANDLERS.sendCounted,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(sentSchema, event.payload, { source: "message.sent payload" });
      const workspace = context.repository;
      const [message, mailbox] = await Promise.all([
        workspace.select(messages, { where: eq(messages.id, payload.messageId), limit: 1 }),
        workspace.select(mailboxes, { where: eq(mailboxes.id, payload.mailboxId), limit: 1 }),
      ]);
      const sent = message[0];
      if (sent === undefined) return;
      const at = sent.sentAt ?? event.occurredAt;
      const domain = domainOfAddress(mailbox[0]?.address ?? sent.fromAddress);
      const queries = [
        ...(await domainSendQueries(workspace, { domain, day: dayOf(at), logger: context.logger })),
        ...(payload.purpose === "cold"
          ? await coldQueries(workspace, sent, { at, domain })
          : await replyQueries(workspace, sent, payload.threadId ?? sent.threadId, at)),
      ];
      for (const query of queries) context.add(query);
    },
  } satisfies EventHandler);
}
