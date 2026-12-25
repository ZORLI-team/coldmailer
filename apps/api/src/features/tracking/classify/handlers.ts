/**
 * Machine-versus-person classification's event handlers (F-047),
 * registered in `src/events/handlers/index.ts`:
 *
 * - `tracking.open_recorded` and `tracking.click_recorded`: label the
 *   recorded open or click by the rules (`rules.ts`) and the signals file,
 *   store the label on its `tracking_events` row and emit
 *   `tracking.classified`. A click that makes a burst with clicks on other
 *   links relabels those clicks Machine too (each with its own event). A
 *   click that would be a person is labelled only once its burst window has
 *   passed (CR-139): it is retried until then, so a scanner's first click
 *   never reaches automations or webhooks as a person before its second
 *   click shows it is a machine.
 * - `triage.completed` for a reply (not automatic mail): the message it
 *   answers has its earlier opens upgraded to A person (AC-F047-3).
 *
 * Idempotent: a row that already has a label is not classified again, and
 * an upgrade changes only opens that are not A person yet. Automations
 * react to `tracking.classified` with the label `person` only (AC-F047-2).
 */
import { TRACKING_ACTIVITY_EVENTS_MAX, TRACKING_CLICK_BURST_SECONDS } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { TRACKING_SIGNALS, type TrackingLabel } from "@ce/core/tracking-signals";
import { parseWith } from "@ce/core/validation";
import { MS_PER_SECOND } from "@ce/core/time";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  isNull,
  lte,
  messages,
  ne,
  or,
  trackingEvents,
  type Row,
  type ScopedRepository,
} from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../../events/registry.ts";
import { NOT_A_REPLY } from "../../results/keys.ts";
import { TRIAGE_INTENTS } from "../../triage/intents.ts";
import { CLASSIFY_ERRORS } from "./errors.ts";
import { classifyHit, inClickBurst, type Verdict } from "./rules.ts";

export const CLASSIFY_HANDLERS = Object.freeze({
  classified: "tracking.classifier",
  replyUpgraded: "tracking.reply_upgrader",
});

const recordedSchema = z.object({ messageId: idSchema("msg") });
const triagedSchema = z.object({
  messageId: idSchema("msg"),
  threadId: idSchema("thr"),
  intent: z.enum(TRIAGE_INTENTS),
});

type TrackingRow = Row<typeof trackingEvents>;

/** Stores the row's new label and emits `tracking.classified` with it. */
function relabel(context: HandlerContext, row: TrackingRow, verdict: Verdict): void {
  const workspace = context.repository;
  context.add(
    workspace.update(
      trackingEvents,
      {
        label: verdict.label,
        labelReason: verdict.reason,
        signalsVersion: TRACKING_SIGNALS.version,
      },
      eq(trackingEvents.id, row.id),
    ),
  );
  const previous: TrackingLabel | null = row.label ?? null;
  context.emit(
    context.followUp("tracking.classified", {
      subject: `message:${row.messageId}`,
      payload: {
        eventId: row.id,
        messageId: row.messageId,
        kind: row.kind,
        label: verdict.label,
        reason: verdict.reason,
        previous,
        signalsVersion: TRACKING_SIGNALS.version,
      },
    }),
  );
}

async function sentAtOf(workspace: ScopedRepository, messageId: string): Promise<number | null> {
  const [message] = await workspace.select(messages, {
    where: eq(messages.id, messageId),
    limit: 1,
  });
  return message?.sentAt ?? null;
}

/** The message's opens up to the hit, and its clicks around it, that a label reads. */
async function othersOf(workspace: ScopedRepository, row: TrackingRow) {
  const burst = TRACKING_CLICK_BURST_SECONDS * MS_PER_SECOND;
  const opens = await workspace.select(trackingEvents, {
    where: and(
      eq(trackingEvents.messageId, row.messageId),
      eq(trackingEvents.kind, "open"),
      ne(trackingEvents.id, row.id),
      lte(trackingEvents.occurredAt, row.occurredAt),
    ),
    orderBy: [asc(trackingEvents.occurredAt)],
    limit: TRACKING_ACTIVITY_EVENTS_MAX,
  });
  const clicks = await workspace.select(trackingEvents, {
    where: and(
      eq(trackingEvents.messageId, row.messageId),
      eq(trackingEvents.kind, "click"),
      ne(trackingEvents.id, row.id),
      gte(trackingEvents.occurredAt, row.occurredAt - burst),
      lte(trackingEvents.occurredAt, row.occurredAt + burst),
    ),
  });
  return { opens, clicks };
}

export function trackingClassifier(): EventHandler {
  return Object.freeze({
    name: CLASSIFY_HANDLERS.classified,
    async handle(event: EventEnvelope, context: HandlerContext) {
      parseWith(recordedSchema, event.payload, { source: `${event.type} payload` });
      const workspace = context.repository;
      const [row] = await workspace.select(trackingEvents, {
        where: eq(trackingEvents.id, event.id),
        limit: 1,
      });
      // Gone past its retention, or labelled already (by a burst or a reply).
      if (row === undefined || row.label !== null) return;
      const { opens, clicks } = await othersOf(workspace, row);
      const sentAt = await sentAtOf(workspace, row.messageId);
      const verdict = classifyHit(row, { sentAt, others: [...opens, ...clicks] }, TRACKING_SIGNALS);
      const burstEndsAt = row.occurredAt + TRACKING_CLICK_BURST_SECONDS * MS_PER_SECOND;
      if (row.kind === "click" && verdict.label !== "machine" && context.now() < burstEndsAt)
        throw new AppError(CLASSIFY_ERRORS.burstOpen, {
          details: { retryAfterSeconds: TRACKING_CLICK_BURST_SECONDS },
        });
      relabel(context, row, verdict);
      if (verdict.reason !== "click_burst") return;
      for (const other of clicks)
        if (other.label !== "machine" && inClickBurst(other, [row]))
          relabel(context, other, verdict);
    },
  } satisfies EventHandler);
}

/** The outgoing message a reply answers: the one it names, else the thread's last sent before it. */
async function answeredBy(workspace: ScopedRepository, reply: Row<typeof messages>) {
  const outbound = eq(messages.direction, "outbound");
  if (reply.inReplyTo !== null) {
    const [named] = await workspace.select(messages, {
      where: and(outbound, eq(messages.rfcMessageId, reply.inReplyTo)),
      limit: 1,
    });
    if (named !== undefined) return named;
  }
  if (reply.threadId === null) return undefined;
  const [last] = await workspace.select(messages, {
    where: and(
      outbound,
      eq(messages.threadId, reply.threadId),
      lte(messages.sentAt, reply.createdAt),
    ),
    orderBy: [desc(messages.sentAt), desc(messages.id)],
    limit: 1,
  });
  return last;
}

export function replyUpgrader(): EventHandler {
  return Object.freeze({
    name: CLASSIFY_HANDLERS.replyUpgraded,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(triagedSchema, event.payload, {
        source: "triage.completed payload",
      });
      if (NOT_A_REPLY.includes(payload.intent)) return;
      const workspace = context.repository;
      const [reply] = await workspace.select(messages, {
        where: eq(messages.id, payload.messageId),
        limit: 1,
      });
      if (reply === undefined || reply.direction !== "inbound") return;
      const answered = await answeredBy(workspace, reply);
      if (answered === undefined) return;
      const opens = await workspace.select(trackingEvents, {
        where: and(
          eq(trackingEvents.messageId, answered.id),
          eq(trackingEvents.kind, "open"),
          lte(trackingEvents.occurredAt, reply.createdAt),
          or(isNull(trackingEvents.label), ne(trackingEvents.label, "person")),
        ),
        orderBy: [asc(trackingEvents.occurredAt), asc(trackingEvents.id)],
      });
      for (const open of opens) relabel(context, open, { label: "person", reason: "reply" });
    },
  } satisfies EventHandler);
}
