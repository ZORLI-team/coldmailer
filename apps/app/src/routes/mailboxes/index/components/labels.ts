/** How a mailbox's health reads on the Mailboxes screen: one status, in words. */
import type { MailboxScreensWord } from "../../components/messages.ts";
import type { MailboxHealth } from "../queries.ts";

type Tone = "positive" | "accent" | "caution" | "waiting" | "neutral" | "critical";

export interface StatusLabel {
  readonly label: MailboxScreensWord;
  readonly tone: Tone;
}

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
  if (mailbox.sending.pauseReason === "manual")
    return { label: "mailboxes.status.pausedByPerson", tone: "neutral" };
  if (mailbox.sending.paused) return { label: "mailboxes.status.paused", tone: "critical" };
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

/** The mailboxes whose sends stopped on their own until someone acts; one a person paused is meant to be. */
export function needsAction(mailboxes: readonly MailboxHealth[]): MailboxHealth[] {
  return mailboxes.filter(
    (mailbox) =>
      mailbox.access === "full" &&
      (mailbox.status === "reconnect_needed" ||
        (mailbox.sending.paused && mailbox.sending.pauseReason !== "manual")),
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
