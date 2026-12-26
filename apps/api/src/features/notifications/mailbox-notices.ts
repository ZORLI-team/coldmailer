/**
 * Notifications that keep mail flowing (AC-F031-1): a mailbox disconnected
 * (`credential.revoked`: Reconnect needed, docs/REFERENCE.md Token
 * lifecycle) or paused by a limit (`mailbox.paused`; its Reconnect
 * needed pause comes with `credential.revoked`, which already tells the
 * owner), a sending domain failing its DNS checks (the owners of its
 * mailboxes), a provider app the provider refused (the admins of its
 * workspace, or the instance's for an instance app), and the instance's
 * alerts (dead letters, queue lag) for its admins.
 */
import { BRAND } from "@ce/brand";
import type { EventEnvelope } from "@ce/core/events";
import { idSchema } from "@ce/core/ids";
import { parseWith } from "@ce/core/validation";
import { APP_ROUTES } from "@ce/core/app-routes";
import { z } from "zod";
import type { HandlerContext } from "../../events/registry.ts";
import type { Notification } from "./deliver.ts";
import { domainName, mailboxFacts, providerAppName, type MailboxFacts } from "./facts.ts";

const mailboxPayload = z.object({ mailboxId: idSchema("mbx") });
const healthPayload = z.object({ mailboxId: idSchema("mbx"), health: z.string() });
const pausedPayload = z.object({ mailboxId: idSchema("mbx"), reason: z.string() });
const domainPayload = z.object({
  domainId: idSchema("dom"),
  failed: z.array(z.string()),
  mailboxIds: z.array(idSchema("mbx")),
});
const brokenPayload = z.object({ providerAppId: idSchema("app"), provider: z.string() });
const alertPayload = z.object({
  alert: z.enum(["dead_letters_unresolved", "queue_lag"]),
  topic: z.string().nullable(),
  count: z.number(),
  minutes: z.number(),
});

/** What went wrong, by the limit that paused the mailbox; other pauses are told elsewhere. */
const PAUSED_BECAUSE: Readonly<Record<string, string>> = {
  bounce_rate: "too many of its emails bounced. Check its list, then resume it.",
  refusal_rate:
    "too many of its emails were refused by spam filters. Check its domain and what it sends, then resume it.",
  complaint_rate:
    "too many of its emails were reported as spam. Check who it writes to and what it sends, then resume it.",
};
const PROVIDER_NAMES: Readonly<Record<string, string>> = {
  google: "Google",
  microsoft: "Microsoft",
};

export async function mailboxDisconnected(
  event: EventEnvelope,
  context: HandlerContext,
): Promise<Notification> {
  const { mailboxId } = parseWith(mailboxPayload, event.payload, {
    source: "credential.revoked payload",
  });
  return disconnected(await mailboxFacts(context.repository, mailboxId));
}

/** A mailbox whose password is refused; one with tokens is told by `credential.revoked` (CR-221). */
export async function mailboxSignedOut(
  event: EventEnvelope,
  context: HandlerContext,
): Promise<Notification | null> {
  const { mailboxId, health } = parseWith(healthPayload, event.payload, {
    source: "mailbox.health_changed payload",
  });
  if (health !== "reconnect_needed") return null;
  const mailbox = await mailboxFacts(context.repository, mailboxId);
  return mailbox.provider === "smtp" ? disconnected(mailbox) : null;
}

function disconnected(mailbox: MailboxFacts): Notification {
  return {
    kind: "mailbox_disconnected",
    audience: { kind: "people", userIds: [mailbox.ownerId] },
    data: {
      title: "Reconnect your mailbox",
      message: `${mailbox.address ?? "Your mailbox"} was disconnected and stopped sending and receiving. Reconnect it to carry on.`,
      link: APP_ROUTES.connectMailbox,
    },
  };
}

export async function mailboxPaused(
  event: EventEnvelope,
  context: HandlerContext,
): Promise<Notification | null> {
  const payload = parseWith(pausedPayload, event.payload, { source: "mailbox.paused payload" });
  const because = PAUSED_BECAUSE[payload.reason];
  if (because === undefined) return null;
  const mailbox = await mailboxFacts(context.repository, payload.mailboxId);
  return {
    kind: "mailbox_paused",
    audience: { kind: "people", userIds: [mailbox.ownerId] },
    data: {
      title: "Sending is paused",
      message: `${mailbox.address ?? "A mailbox"} stopped sending: ${because}`,
      link: APP_ROUTES.connectMailbox,
    },
  };
}

export async function domainFailed(
  event: EventEnvelope,
  context: HandlerContext,
): Promise<Notification> {
  const payload = parseWith(domainPayload, event.payload, { source: "domain.failed payload" });
  const [name, ...owners] = await Promise.all([
    domainName(context.repository, payload.domainId),
    ...payload.mailboxIds.map(async (id) => (await mailboxFacts(context.repository, id)).ownerId),
  ]);
  const records = payload.failed.map((record) => record.toUpperCase()).join(", ");
  return {
    kind: "domain_failed",
    audience: { kind: "people", userIds: owners },
    data: {
      title: "A sending domain fails its checks",
      message: `${name ?? "A sending domain"} fails its ${records} check. Its mailboxes do not send until it passes again.`,
      link: APP_ROUTES.domains,
    },
  };
}

export async function providerAppBroken(
  event: EventEnvelope,
  context: HandlerContext,
): Promise<Notification> {
  const payload = parseWith(brokenPayload, event.payload, {
    source: "provider_app.broken payload",
  });
  const name = await providerAppName(context.repository, payload.providerAppId);
  const provider = PROVIDER_NAMES[payload.provider] ?? payload.provider;
  return {
    kind: "provider_app_broken",
    audience: event.workspaceId === null ? { kind: "instance_admins" } : { kind: "admins" },
    data: {
      title: "A provider app stopped working",
      message: `${provider} refused the app ${name === null ? "" : `"${name}" `}that signs in its mailboxes. Check its client id and secret.`,
      link: APP_ROUTES.providerApps,
    },
  };
}

export function systemAlert(event: EventEnvelope): Notification {
  const payload = parseWith(alertPayload, event.payload, { source: "alert.raised payload" });
  const message =
    payload.alert === "dead_letters_unresolved"
      ? `${String(payload.count)} failed events have waited ${String(payload.minutes)} minutes for someone to look at them.`
      : `The ${payload.topic ?? "event"} queue is ${String(payload.minutes)} minutes behind, with ${String(payload.count)} events waiting.`;
  return {
    kind: "system_alert",
    audience: { kind: "instance_admins" },
    data: { title: `${BRAND.name} needs a look`, message, link: null, alert: payload.alert },
  };
}
