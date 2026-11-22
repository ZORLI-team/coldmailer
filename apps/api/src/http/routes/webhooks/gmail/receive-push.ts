/**
 * Receiving a Gmail push (AC-F019-2): the Google-signed token is verified
 * before the body is read (CL-SEC-03), then the push names a mailbox; when
 * it is a connected, usable mailbox of this endpoint's provider app,
 * `mail.notification_received` wakes its sync, which reads the changes from
 * the stored history position (the push's own history id is not trusted).
 * A push seen before (same subscription and Pub/Sub message id, while its
 * token could still be replayed) changes nothing. Pub/Sub retries anything
 * but a 2xx, so a push about a mailbox we do not serve is acknowledged as
 * `ignored`.
 */
import { WEBHOOK_REPLAY_WINDOW_SECONDS } from "@ce/core/constants";
import { AppError, CORE_ERRORS, toAppError } from "@ce/core/errors";
import { createEvent, getEvent } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { parseGmailPush, verifyPushToken, type GmailPush } from "@ce/adapters/mail/gmail";
import { usableMailbox } from "../../../../features/mailboxes/index.ts";
import { commitAndDispatch } from "../../../../events/publish.ts";
import type { EventRuntime } from "../../../../events/runtime.ts";
import { gmailPushOverrides } from "./overrides.ts";
import type { GmailPushOutcome } from "./schemas.ts";
import { pushApp, pushTarget, type PushTarget } from "./target.ts";

export const GMAIL_PUSH_ACTOR = "gmail_push";
const MS_PER_SECOND = 1000;

export interface PushRequest {
  readonly runtime: EventRuntime;
  readonly kv: KVNamespace;
  readonly logger: Logger;
  readonly correlationId: string;
  /** The endpoint's URL without its query: the token's audience. */
  readonly url: string;
  readonly authorization: string | undefined;
  readonly body: () => Promise<unknown>;
  readonly account: Id<"ws"> | null;
  readonly providerAppId: Id<"app">;
}

async function replayKey(push: GmailPush): Promise<string> {
  const bytes = new TextEncoder().encode(`${push.subscription}\n${push.messageId}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return `gmail_push:${[...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

async function wake(request: PushRequest, target: PushTarget): Promise<void> {
  const { runtime, logger, correlationId } = request;
  const event = createEvent(
    getEvent("mail.notification_received", 1),
    {
      workspaceId: target.workspaceId,
      subject: `mailbox:${target.mailboxId}`,
      actor: GMAIL_PUSH_ACTOR,
      correlationId,
      payload: { mailboxId: target.mailboxId, provider: "google", source: "push" },
    },
    { newId: runtime.newId, now: runtime.now },
  );
  const uow = runtime.db.forWorkspace(target.workspaceId).unitOfWork();
  await commitAndDispatch(runtime, uow, [event], logger);
}

/** The mailbox to wake, or null when no usable mailbox of the app has the push's address. */
async function targetOf(request: PushRequest, push: GmailPush): Promise<PushTarget | null> {
  const { db } = request.runtime;
  const target = await pushTarget(db, request.account, request.providerAppId, push.address);
  if (target === null) return null;
  try {
    await usableMailbox(db, target.workspaceId, target.mailboxId);
    return target;
  } catch (error) {
    const { code } = toAppError(error);
    request.logger.info("gmail push for a mailbox that does not sync", {
      mailboxId: target.mailboxId,
      code,
    });
    return null;
  }
}

export async function receivePush(request: PushRequest): Promise<GmailPushOutcome> {
  const overrides = gmailPushOverrides();
  let claims;
  try {
    claims = await verifyPushToken(request.authorization, {
      audience: request.url,
      fetch: overrides.fetch,
      now: () => overrides.now(),
    });
  } catch (error) {
    const { code, details } = toAppError(error);
    request.logger.warn("gmail push refused", { code, reason: String(details["reason"] ?? "") });
    throw error;
  }
  const push = parseGmailPush(await request.body());
  const key = await replayKey(push);
  if ((await request.kv.get(key)) !== null) return "replayed";
  if ((await pushApp(request.runtime.db, request.account, request.providerAppId)) === null)
    throw new AppError(CORE_ERRORS.notFound, { details: { providerAppId: request.providerAppId } });

  const target = await targetOf(request, push);
  if (target !== null) await wake(request, target);
  const left = Math.ceil(claims.expiresAt - overrides.now() / MS_PER_SECOND);
  // Best effort: without the mark a redelivery wakes one more sync, which reads Gmail and
  // changes nothing; failing here would make Google redeliver anyway (CR-123, PERF-11).
  await request.kv
    .put(key, "1", { expirationTtl: Math.max(left, WEBHOOK_REPLAY_WINDOW_SECONDS) })
    .catch(() => undefined);
  return target === null ? "ignored" : "woken";
}
