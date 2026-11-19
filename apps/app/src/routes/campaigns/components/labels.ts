/** How a campaign's state and its launch checks read on the campaign screens. */
import { t, type MessageKey } from "../../../messages/index.ts";
import type { CampaignSummary, LaunchCheck } from "../queries.ts";

type Tone = "positive" | "accent" | "caution" | "waiting" | "neutral" | "critical";

export const STATUS: Readonly<
  Record<CampaignSummary["status"], { label: MessageKey; tone: Tone }>
> = {
  draft: { label: "campaigns.status.draft", tone: "neutral" },
  active: { label: "campaigns.status.active", tone: "positive" },
  paused: { label: "campaigns.status.paused", tone: "waiting" },
  archived: { label: "campaigns.status.archived", tone: "neutral" },
};

export const PROBLEM: Readonly<Record<NonNullable<LaunchCheck["problem"]>, MessageKey>> = {
  pool_empty: "campaigns.check.pool_empty",
  mailbox_unusable: "campaigns.check.mailbox_unusable",
  domain_not_added: "campaigns.check.domain_not_added",
  domain_failing: "campaigns.check.domain_failing",
  main_domain: "campaigns.check.main_domain",
  too_many_mailboxes: "campaigns.check.too_many_mailboxes",
  footer_missing: "campaigns.check.footer_missing",
  sequence_slots: "campaigns.check.sequence_slots",
};

/** "InvoiceBot to Agency finance lead, version 3." */
export function targetLine(campaign: CampaignSummary): string {
  const values = {
    persona: campaign.persona.name ?? t("campaigns.unnamed"),
    version: campaign.persona.version,
  };
  return campaign.offer?.name == null
    ? t("campaigns.targetPersona", values)
    : t("campaigns.target", { ...values, offer: campaign.offer.name });
}
