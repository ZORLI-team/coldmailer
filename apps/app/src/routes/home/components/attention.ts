/**
 * What stops sending even once every Home step is done (CR-123, UI-3): a
 * signed-out mailbox, a sending domain failing its checks, or work that waits
 * while no agent is running (CR-186).
 */
import { APP_ROUTES } from "@ce/core/app-routes";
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

/** Signed-out mailboxes, failing sending domains, and work no agent is there to do. */
export function needsAttention(reads: StepReads): Attention[] {
  const mailboxes = (reads.mailboxes.data?.items ?? [])
    .filter((mailbox) => mailbox.status === "reconnect_needed")
    .map((mailbox) => ({
      key: mailbox.id,
      text: ht("attention.mailbox", { address: mailbox.address }),
      link: { to: APP_ROUTES.mailboxes } as const,
      action: ht("attention.mailbox.open"),
    }));
  const domains = (reads.domains.data?.items ?? [])
    .filter((domain) => domain.status === "failing")
    .map((domain) => ({
      key: domain.domain,
      text: ht("attention.domain", { domain: domain.domain }),
      link: { to: APP_ROUTES.domains, hash: "records-to-fix" } as const,
      action: ht("attention.domain.open"),
    }));
  // Before the first agent, connecting one is a step of its own.
  const { connected = false, waiting = 0 } = reads.agents.data ?? {};
  const agents =
    connected && waiting > 0
      ? [
          {
            key: "agents",
            text: ht(waiting === 1 ? "attention.agent.one" : "attention.agent.many", {
              count: waiting,
            }),
            link: { to: APP_ROUTES.tasks } as const,
            action: ht("attention.agent.open"),
          },
        ]
      : [];
  return [...mailboxes, ...domains, ...agents];
}
