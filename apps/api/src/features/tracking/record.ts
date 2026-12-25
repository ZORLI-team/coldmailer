/**
 * Recording an open or a click (F-046): one `tracking_events` row and its
 * `tracking.open_recorded` or `tracking.click_recorded` event (the row's id
 * is the event's), in one batch with the workspace's entry in the retention
 * schedule. The client's IP address is truncated before it is stored
 * (AC-F046-3); the row expires after the workspace's retention days
 * (TRACKING_RETENTION_DAYS at most), when the retention job deletes it.
 * Every request is kept, HEAD and repeats too: telling machines from people
 * is F-047's.
 */
import { TRACKING_USER_AGENT_MAX_CHARACTERS } from "@ce/core/constants";
import { createEvent, getEvent } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { MS_PER_DAY } from "@ce/core/time";
import { and, eq, gt, trackingEvents, trackingExpiry } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import type { EventRuntime } from "../../events/runtime.ts";
import { truncateIp } from "./ip.ts";
import { trackingSettingsOf } from "./settings.ts";

export type Hit =
  | { readonly kind: "open"; readonly messageId: Id<"msg"> }
  | { readonly kind: "click"; readonly messageId: Id<"msg">; readonly position: number };

/** What the request says about who asked: never the full address. */
export interface Requester {
  readonly method: "GET" | "HEAD";
  readonly ip: string | null;
  readonly userAgent: string | null;
  readonly country: string | null;
  readonly asn: number | null;
}

/** The requester of a request reaching a tracking host through Cloudflare. */
export function requesterOf(request: Request): Requester {
  const cf = (request as Request & { cf?: { country?: unknown; asn?: unknown } }).cf;
  const userAgent = request.headers.get("user-agent");
  return {
    method: request.method === "HEAD" ? "HEAD" : "GET",
    ip: request.headers.get("cf-connecting-ip"),
    userAgent: userAgent === null ? null : userAgent.slice(0, TRACKING_USER_AGENT_MAX_CHARACTERS),
    country: typeof cf?.country === "string" ? cf.country : null,
    asn: typeof cf?.asn === "number" ? cf.asn : null,
  };
}

/** Stores the hit and emits its event; answers the event's (and row's) id. */
export async function recordHit(
  runtime: EventRuntime,
  logger: Logger,
  workspaceId: Id<"ws">,
  hit: Hit,
  requester: Requester,
): Promise<string> {
  const settings = await trackingSettingsOf(runtime, logger, workspaceId);
  const now = runtime.now();
  const expiresAt = now + settings.retentionDays * MS_PER_DAY;
  const definition =
    hit.kind === "open"
      ? getEvent("tracking.open_recorded", 1)
      : getEvent("tracking.click_recorded", 1);
  const payload =
    hit.kind === "open"
      ? { messageId: hit.messageId, method: requester.method }
      : { messageId: hit.messageId, position: hit.position, method: requester.method };
  const event = createEvent(
    definition,
    {
      workspaceId,
      subject: `message:${hit.messageId}`,
      actor: "system",
      correlationId: runtime.newId("cor"),
      causationId: null,
      payload,
    },
    { newId: runtime.newId, now: runtime.now },
  );
  const workspace = runtime.db.forWorkspace(workspaceId);
  const instance = runtime.db.forInstance();
  const uow = workspace.unitOfWork();
  uow.add(
    workspace.insert(trackingEvents, {
      id: event.id,
      messageId: hit.messageId,
      kind: hit.kind,
      linkPosition: hit.kind === "click" ? hit.position : null,
      method: requester.method,
      ipPrefix: truncateIp(requester.ip),
      userAgent: requester.userAgent,
      country: requester.country,
      asn: requester.asn,
      occurredAt: now,
      expiresAt,
    }),
  );
  uow.add(
    instance.insert(
      trackingExpiry,
      { eventsWorkspaceId: workspaceId, dueAt: expiresAt },
      { ignoreConflicts: true },
    ),
  );
  uow.add(
    instance.update(
      trackingExpiry,
      { dueAt: expiresAt },
      and(eq(trackingExpiry.eventsWorkspaceId, workspaceId), gt(trackingExpiry.dueAt, expiresAt)),
    ),
  );
  await commitAndDispatch(runtime, uow, [event], logger);
  return event.id;
}
