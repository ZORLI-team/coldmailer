/**
 * The rewrite step of the send renderer (F-046): the send interface hands
 * every claimed message here before the adapter sends it, so the raw copy it
 * stores is what was sent. A cold email is tracked only when the workspace
 * has tracking enabled, has an active tracking domain (`trackingHostFor`,
 * F-045), and its controls ask for it:
 *
 * - clicks: each link (but untracked ones) becomes
 *   `https://<tracking host>/c/<signed token>`, and its destination is
 *   stored by message and position (AC-F046-1);
 * - opens: an image `https://<tracking host>/o/<signed token>` goes into the
 *   HTML part, only when there is one, and never for a recipient in
 *   TRACKING_BLOCKED_COUNTRIES (AC-F046-2).
 *
 * Replies are never tracked. Anything that stops tracking (no MASTER_KEY,
 * the links not stored) sends the email untracked: tracking never holds up
 * or fails a send.
 */
import type { OutgoingMail } from "@ce/adapters";
import { toAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import { eq, trackedLinks } from "@ce/db";
import type { EventRuntime } from "../../events/runtime.ts";
import { trackingHostFor } from "../tracking-domains/index.ts";
import { controlsOf, effectiveTracking, sourceOf } from "./controls.ts";
import { CLICK_PATH, OPEN_PATH } from "./paths.ts";
import { rewriteLinks, withOpenImage, type FoundLink } from "./links.ts";
import { opensBlockedFor } from "./region.ts";
import { trackingSettingsOf } from "./settings.ts";
import { clickToken, openToken } from "./token.ts";

export interface TrackingDeps {
  readonly runtime: EventRuntime;
  readonly logger: Logger;
  /** MASTER_KEY, which signs the tokens. */
  readonly masterKey: string | undefined;
}

/** The message being sent, as tracking needs it. */
export interface OutgoingEmail {
  readonly workspaceId: Id<"ws">;
  readonly messageId: Id<"msg">;
  readonly purpose: "cold" | "reply";
  readonly idempotencyKey: string;
  /** The one recipient of a cold email. */
  readonly recipient: string;
}

async function storeLinks(
  runtime: EventRuntime,
  email: OutgoingEmail,
  links: readonly FoundLink[],
): Promise<void> {
  const workspace = runtime.db.forWorkspace(email.workspaceId);
  // A retry of the same message rewrites it again: its links are replaced, not added to.
  const replace = workspace.delete(trackedLinks, eq(trackedLinks.messageId, email.messageId));
  if (links.length === 0) {
    await runtime.db.batch([replace]);
    return;
  }
  const rows = links.map((link) => ({ messageId: email.messageId, ...link }));
  await runtime.db.batch([replace, ...workspace.insertMany(trackedLinks, rows)]);
}

async function tracked(
  deps: TrackingDeps,
  email: OutgoingEmail,
  mail: OutgoingMail,
): Promise<OutgoingMail> {
  const { runtime, logger, masterKey } = deps;
  const settings = await trackingSettingsOf(runtime, logger, email.workspaceId);
  if (!settings.enabled) return mail;
  const host = await trackingHostFor(runtime.db, email.workspaceId);
  if (host === null) return mail;
  const source = await sourceOf(runtime.db, email.workspaceId, email.idempotencyKey);
  const controls = await controlsOf(runtime.db, email.workspaceId, source);
  const tracking = effectiveTracking(settings, controls.campaign, controls.step);
  const recipient = {
    address: email.recipient,
    timeZone: source?.timeZone ?? null,
    companyDomain: source?.companyDomain ?? null,
  };
  const opens = tracking.opens && mail.html !== null && !opensBlockedFor(recipient);
  if (!tracking.clicks && !opens) return mail;

  let { text, html } = mail;
  let links: readonly FoundLink[] = [];
  if (tracking.clicks) {
    const input = { text, html, untracked: tracking.untrackedLinks, trackingHost: host };
    links = rewriteLinks(input, () => "").links;
    const urls = new Map<number, string>();
    for (const link of links) {
      const token = await clickToken(masterKey, email.workspaceId, {
        messageId: email.messageId,
        position: link.position,
      });
      urls.set(link.position, `https://${host}${CLICK_PATH}${token}`);
    }
    ({ text, html } = rewriteLinks(input, (position) => urls.get(position) ?? ""));
  }
  if (opens && html !== null) {
    const token = await openToken(masterKey, email.workspaceId, email.messageId);
    html = withOpenImage(html, `https://${host}${OPEN_PATH}${token}`);
  }
  await storeLinks(runtime, email, links);
  logger.info("email tracked", {
    messageId: email.messageId,
    links: links.length,
    opens: html !== mail.html && opens,
  });
  return { ...mail, text, html };
}

/** The email as it is sent: tracked as its controls say, else unchanged. */
export async function trackOutgoing(
  deps: TrackingDeps,
  email: OutgoingEmail,
  mail: OutgoingMail,
): Promise<OutgoingMail> {
  if (email.purpose !== "cold") return mail;
  try {
    return await tracked(deps, email, mail);
  } catch (error) {
    const { code, kind } = toAppError(error);
    deps.logger.warn("email sent untracked", { messageId: email.messageId, code, kind });
    return mail;
  }
}
