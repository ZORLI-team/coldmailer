/** How a campaign's state and its launch checks read on the campaign screens. */
import { lw, type CampaignListWord } from "./messages.ts";
import type { CampaignSummary } from "../queries.ts";

type Tone = "positive" | "accent" | "caution" | "waiting" | "neutral" | "critical";

const STATUS: Readonly<Record<CampaignSummary["status"], { label: CampaignListWord; tone: Tone }>> =
  {
    draft: { label: "campaigns.status.draft", tone: "neutral" },
    active: { label: "campaigns.status.active", tone: "positive" },
    paused: { label: "campaigns.status.paused", tone: "waiting" },
    archived: { label: "campaigns.status.archived", tone: "neutral" },
  };

const ENDED = { label: "campaigns.status.ended", tone: "neutral" } as const;

/** Its state; one launched whose last day has passed has ended (CR-260). */
export const statusOf = ({ status, ended }: CampaignSummary) =>
  ended && (status === "active" || status === "paused") ? ENDED : STATUS[status];

/** "InvoiceBot to Agency finance lead, version 3." */
export function targetLine(campaign: CampaignSummary): string {
  const values = {
    persona: campaign.persona.name ?? lw("campaigns.unnamed"),
    version: campaign.persona.version,
  };
  return campaign.offer?.name == null
    ? lw("campaigns.targetPersona", values)
    : lw("campaigns.target", { ...values, offer: campaign.offer.name });
}
