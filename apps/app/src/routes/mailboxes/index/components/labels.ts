/** How a mailbox's health reads on the Mailboxes screen: one status, in words. */
import { mxw, type MailboxScreensWord } from "../../components/messages.ts";
import type { MailboxHealth } from "../queries.ts";

type Tone = "positive" | "accent" | "caution" | "waiting" | "neutral" | "critical";

export interface StatusLabel {
  readonly label: MailboxScreensWord;
  readonly tone: Tone;
}

type PauseReason = NonNullable<MailboxHealth["sending"]["pauseReason"]>;

const PAUSED: Readonly<Record<PauseReason, MailboxScreensWord>> = {
  bounce_rate: "mailboxes.status.paused",
  refusal_rate: "mailboxes.status.pausedRefused",
  complaint_rate: "mailboxes.status.pausedComplaints",
  manual: "mailboxes.status.pausedManual",
};

/** The one status a mailbox shows: what stops it first, else how it sends. */
export function statusOf(mailbox: MailboxHealth): StatusLabel {
  switch (mailbox.status) {
    case "reconnect_needed":
      return { label: "mailboxes.status.reconnect", tone: "caution" };
    case "awaiting_transfer":
      return { label: "mailboxes.status.transfer", tone: "waiting" };
    case "stopped":
      return { label: "mailboxes.status.stopped", tone: "critical" };
    case "degraded":
      return { label: "mailboxes.status.degraded", tone: "caution" };
    case "connected":
      break;
  }
  if (mailbox.sending.pauseReason === "manual") return { label: PAUSED.manual, tone: "neutral" };
  if (mailbox.sending.paused)
    return { label: PAUSED[mailbox.sending.pauseReason ?? "bounce_rate"], tone: "critical" };
  if (mailbox.sending.domain !== "passing")
    return { label: "mailboxes.status.domain", tone: "caution" };
  if (mailbox.sending.warming) return { label: "mailboxes.status.warming", tone: "accent" };
  return { label: "mailboxes.status.healthy", tone: "positive" };
}

export const PROVIDER: Readonly<Record<MailboxHealth["provider"], MailboxScreensWord>> = {
  google: "mailboxes.provider.google",
  microsoft: "mailboxes.provider.microsoft",
  smtp: "mailboxes.provider.smtp",
};

const PERCENT = 100;

/** A bounce rate as a percentage with one decimal, such as "0.4%". */
export function percent(rate: number): string {
  return `${(Math.round(rate * PERCENT * 10) / 10).toString()}%`;
}

/** Why a paused mailbox is paused, as its banner's title and text. */
export function pausedWords({ address, sending }: MailboxHealth): { title: string; text: string } {
  const { bounces } = sending;
  switch (sending.pauseReason) {
    case "refusal_rate":
      return {
        title: mxw("mailboxes.pausedRefused.title", { address }),
        text: mxw("mailboxes.pausedRefused.text", { count: sending.refused, sent: bounces.sent }),
      };
    case "complaint_rate":
      return {
        title: mxw("mailboxes.pausedComplaints.title", { address }),
        text: mxw("mailboxes.pausedComplaints.text", {
          count: sending.complaints,
          sent: bounces.sent,
        }),
      };
    case "manual":
      return {
        title: mxw("mailboxes.pausedManual.title", { address }),
        text: mxw("mailboxes.pausedManual.text"),
      };
    case "bounce_rate":
    case null:
      return {
        title: mxw("mailboxes.paused.title", { address }),
        text: mxw("mailboxes.paused.text", {
          bounced: bounces.bounced,
          sent: bounces.sent,
          rate: percent(bounces.rate),
          limit: percent(sending.pauseRate),
        }),
      };
  }
}

/** The mailboxes whose sends are stopped until someone acts. */
export function needsAction(mailboxes: readonly MailboxHealth[]): MailboxHealth[] {
  return mailboxes.filter(
    (mailbox) =>
      mailbox.access === "full" &&
      (mailbox.status === "reconnect_needed" || mailbox.sending.paused),
  );
}

/** The mailboxes whose replies keep failing to be read; a signed-out one already says so. */
export function notRead(mailboxes: readonly MailboxHealth[]): MailboxHealth[] {
  return mailboxes.filter(
    (mailbox) =>
      mailbox.access === "full" &&
      mailbox.status !== "reconnect_needed" &&
      mailbox.reading.failingSince !== null,
  );
}
