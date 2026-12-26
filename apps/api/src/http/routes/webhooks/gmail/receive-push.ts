/**
 * Receiving a Gmail push (AC-F019-2): the Google-signed token is verified,
 * and its signer must be a service account of the app's Pub/Sub topic's
 * project (CR-123, SEC-6), before the body is read (CL-SEC-03); then the
 * push names a mailbox; when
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
import { MS_PER_SECOND } from "@ce/core/time";
import {
  GMAIL_ERRORS,
  parseGmailPush,
  verifyPushToken,
  type GmailPush,
} from "@ce/adapters/mail/gmail";
import { usableMailbox } from "../../../../features/mailboxes/index.ts";
import { commitAndDispatch } from "../../../../events/publish.ts";
import type { EventRuntime } from "../../../../events/runtime.ts";
import { gmailPushOverrides } from "./overrides.ts";
import type { GmailPushOutcome } from "./schemas.ts";
import { pushApp, pushTarget, type PushTarget } from "./target.ts";

export const GMAIL_PUSH_ACTOR = "gmail_push";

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

/**
 * The push must be signed by a service account of the topic's own Google
 * Cloud project (docs/self-hosting/google.md, step 4), not by anyone's that
 * points a subscription at this URL (CR-123, SEC-6).
 */
function assertProjectAccount(logger: Logger, topic: string | null, serviceAccount: string) {
  const project = /^projects\/([^/]+)\/topics\//.exec(topic ?? "")?.[1];
  if (project !== undefined && serviceAccount.endsWith(`@${project}.iam.gserviceaccount.com`))
    return;
  logger.warn("gmail push refused", { code: GMAIL_ERRORS.pushUnverified.code, reason: "project" });
  throw new AppError(GMAIL_ERRORS.pushUnverified, { details: { reason: "project" } });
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
  const app = await pushApp(request.runtime.db, request.account, request.providerAppId);
  if (app === null)
    throw new AppError(CORE_ERRORS.notFound, { details: { providerAppId: request.providerAppId } });
  assertProjectAccount(request.logger, app.pubsubTopic, claims.serviceAccount);
  const push = parseGmailPush(await request.body());
  const key = await replayKey(push);
  if ((await request.kv.get(key)) !== null) return "replayed";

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
