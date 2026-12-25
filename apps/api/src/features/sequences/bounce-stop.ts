/**
 * The sequence engine's handler for `bounce.detected` (AC-F032-2, CR-169): a
 * bounce may stop the enrolment whose step it is about. See `handlers.ts`.
 */
import { SOFT_BOUNCE_STOP_EMAILS } from "@ce/core/constants";
import type { EventEnvelope } from "@ce/core/events";
import { ID_BODY_PATTERN, idSchema, type Id } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import type { ScopedRepository } from "@ce/db";
import { z } from "zod";
import type { EventHandler, HandlerContext } from "../../events/registry.ts";
import { isFinalRefusal, isRefusal, SENDER_LIMIT_STATUS } from "../deliverability/problem.ts";
import { otherSoftBounces } from "../deliverability/store.ts";
import { findMessage } from "../send/store.ts";
import { workerDeps, type SequenceDeps } from "./deps.ts";
import type { StopReason } from "./events.ts";
import { changeContext, SEQUENCE_HANDLERS, wakeAll, workspaceOf } from "./handlers.ts";
import { findEnrollment } from "./store.ts";
import { stopEnrollment } from "./transitions.ts";

const bouncePayload = z.object({
  bouncedMessageId: idSchema("msg"),
  kind: z.enum(["hard", "soft"]),
  status: z.string().nullable(),
  recipientHash: z.string(),
});
const stepKey = z.string().regex(new RegExp(`^(enr_${ID_BODY_PATTERN}):\\d+$`));

/**
 * Why a bounce stops its person's enrolment, or null when it goes on: a hard
 * bounce; a refusal, as writing again only repeats it and tells the filter
 * the sender does not listen; or the SOFT_BOUNCE_STOP_EMAILS'th email to them
 * that soft bounced (CR-169).
 */
async function bounceStop(
  payload: z.infer<typeof bouncePayload>,
  repository: ScopedRepository,
): Promise<StopReason | null> {
  if (payload.kind === "hard") return "bounced";
  if (isFinalRefusal(payload.status)) return "not_delivered";
  if (payload.status === SENDER_LIMIT_STATUS || isRefusal(payload.status)) return null;
  const others = await otherSoftBounces(
    repository,
    payload.recipientHash,
    payload.bouncedMessageId,
    SOFT_BOUNCE_STOP_EMAILS,
  );
  return others + 1 >= SOFT_BOUNCE_STOP_EMAILS ? "not_delivered" : null;
}

export function bounceStopper(deps: SequenceDeps = workerDeps): EventHandler {
  return Object.freeze({
    name: SEQUENCE_HANDLERS.bounceStopped,
    async handle(event: EventEnvelope, context: HandlerContext) {
      const payload = parseWith(bouncePayload, event.payload, {
        source: "bounce.detected payload",
      });
      const workspaceId = workspaceOf(event);
      const runtime = await deps.runtime();
      const reason = await bounceStop(payload, runtime.db.forWorkspace(workspaceId));
      if (reason === null) return;
      const bounced = await findMessage(runtime.db, workspaceId, payload.bouncedMessageId);
      const key = stepKey.safeParse(bounced?.idempotencyKey);
      if (!key.success) return;
      const enrollmentId = key.data.slice(0, key.data.indexOf(":"));
      const row = await findEnrollment(runtime.db, workspaceId, enrollmentId);
      if (row === null) return;
      const change = changeContext(runtime, event, context);
      const stopped = await stopEnrollment(change, row, reason, payload.bouncedMessageId);
      if (stopped !== null) await wakeAll(deps, context, [row.id as Id<"enr">]);
    },
  } satisfies EventHandler);
}
