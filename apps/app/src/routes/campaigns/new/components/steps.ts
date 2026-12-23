/**
 * The new campaign wizard's steps (T-093, CR-114; board CampaignWizard),
 * worked out from the server: the draft once it exists (its offer, persona,
 * sequence, mailboxes and footer), and the workspace's companies. Before the
 * draft exists, the offer and persona picked so far live in the page's
 * address, so a reload keeps them; nothing is kept in browser storage. A
 * draft an agent made opens at its first unfinished step.
 */
import type { Schemas } from "@ce/client";
import type { WizardStep } from "../../../../components/wizard/steps.ts";
import { ct, type CampaignWizardWord } from "./messages.ts";

import { STEP_IDS, type StepId } from "./step-ids.ts";

export { STEP_IDS, type StepId };

const TITLE: Record<StepId, CampaignWizardWord> = {
  offer: "step.offer",
  persona: "step.persona",
  sequence: "step.sequence",
  mailboxes: "step.mailboxes",
  companies: "step.companies",
  review: "step.review",
};

export interface Progress {
  /** The draft, once it is saved. */
  draft: Schemas.Campaign | null;
  /** The offer picked in this visit, from the page's address. */
  offerId: string | undefined;
  /** The persona picked in this visit, from the page's address. */
  personaId: string | undefined;
  /** How many companies the workspace has; undefined while unknown. */
  companies: number | undefined;
}

/** Its own footer, or the workspace's (CR-164): either passes the launch check. */
function footed(draft: Schemas.Campaign): boolean {
  return draft.footer !== null || draft.checks.some((each) => each.key === "footer" && each.ok);
}

/** Which steps are done. The review is done only once the campaign has launched. */
export function campaignSteps({ draft, offerId, personaId, companies }: Progress) {
  const saved = draft !== null;
  const done: Record<StepId, boolean> = {
    offer: saved || offerId !== undefined,
    persona: saved || personaId !== undefined,
    sequence: saved,
    mailboxes: saved && draft.mailboxIds.length > 0 && footed(draft),
    companies: (companies ?? 0) > 0,
    review: saved && draft.status !== "draft",
  };
  return STEP_IDS.map((id): WizardStep<StepId> => ({
    id,
    title: ct(TITLE[id]),
    done: done[id],
    optional: id === "companies",
  }));
}

/** "InvoiceBot to Agency finance lead": a first name for the draft, changed on the review. */
export function suggestedName(offer: string | null, persona: string | null): string {
  if (persona === null) return "";
  return offer === null ? persona : ct("name.suggested", { offer, persona });
}
