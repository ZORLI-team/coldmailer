/** How a campaign's state and its launch checks read on the campaign screens. */
import { t, type MessageKey } from "../../../messages/index.ts";
import type { CampaignSummary } from "../queries.ts";

type Tone = "positive" | "accent" | "caution" | "waiting" | "neutral" | "critical";

export const STATUS: Readonly<
  Record<CampaignSummary["status"], { label: MessageKey; tone: Tone }>
> = {
  draft: { label: "campaigns.status.draft", tone: "neutral" },
  active: { label: "campaigns.status.active", tone: "positive" },
  paused: { label: "campaigns.status.paused", tone: "waiting" },
  archived: { label: "campaigns.status.archived", tone: "neutral" },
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
