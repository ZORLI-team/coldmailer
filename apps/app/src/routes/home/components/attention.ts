/**
 * What stops sending even once every Home step is done (CR-123, UI-3): a
 * signed-out mailbox, or a sending domain failing its checks.
 */
import { ht } from "./messages.ts";
import type { StepLink, StepReads } from "./steps.ts";

/** Something that stops sending even once every step is done (CR-123, UI-3). */
export interface Attention {
  key: string;
  text: string;
  link: StepLink;
  /** The link's own words, so two links on the list never read the same (CR-150). */
  action: string;
}

/** Signed-out mailboxes and failing sending domains. */
export function needsAttention(reads: StepReads): Attention[] {
  const mailboxes = (reads.mailboxes.data?.items ?? [])
    .filter((mailbox) => mailbox.status === "reconnect_needed")
    .map((mailbox) => ({
      key: mailbox.id,
      text: ht("attention.mailbox", { address: mailbox.address }),
      link: { to: "/mailboxes" } as const,
      action: ht("attention.mailbox.open"),
    }));
  const domains = (reads.domains.data?.items ?? [])
    .filter((domain) => domain.status === "failing")
    .map((domain) => ({
      key: domain.domain,
      text: ht("attention.domain", { domain: domain.domain }),
      link: { to: "/mailboxes/domains", hash: "records-to-fix" } as const,
      action: ht("attention.domain.open"),
    }));
  return [...mailboxes, ...domains];
}
