/**
 * The new campaign wizard's guide column (T-093; boards CampaignWizard and
 * Patterns): what this step is, why it matters and three short steps, then
 * the exact prompt for an agent, which drafts but never launches. Every
 * prompt asks only for what the API's MCP tools do.
 */
import type { Schemas } from "@ce/client";
import { AgentPrompt } from "../../../../components/guide/agent-prompt.tsx";
import { GuidePanel } from "../../../../components/guide/guide-panel.tsx";
import { GUIDES } from "../../../../components/guide/links.ts";
import { ct, type CampaignWizardWord } from "./messages.ts";
import type { StepId } from "./step-ids.ts";

type GuideWords = readonly [
  CampaignWizardWord,
  CampaignWizardWord,
  CampaignWizardWord,
  CampaignWizardWord,
  CampaignWizardWord,
];

const GUIDE: Readonly<Record<StepId, GuideWords>> = {
  offer: ["guide.offer.what", "guide.offer.why", "guide.offer.1", "guide.offer.2", "guide.offer.3"],
  persona: [
    "guide.persona.what",
    "guide.persona.why",
    "guide.persona.1",
    "guide.persona.2",
    "guide.persona.3",
  ],
  sequence: [
    "guide.sequence.what",
    "guide.sequence.why",
    "guide.sequence.1",
    "guide.sequence.2",
    "guide.sequence.3",
  ],
  mailboxes: [
    "guide.mailboxes.what",
    "guide.mailboxes.why",
    "guide.mailboxes.1",
    "guide.mailboxes.2",
    "guide.mailboxes.3",
  ],
  companies: [
    "guide.companies.what",
    "guide.companies.why",
    "guide.companies.1",
    "guide.companies.2",
    "guide.companies.3",
  ],
  review: [
    "guide.review.what",
    "guide.review.why",
    "guide.review.1",
    "guide.review.2",
    "guide.review.3",
  ],
};

/** The agent's prompt for a step: before the draft exists, one that makes it. */
export function stepPrompt(step: StepId, draft: Schemas.Campaign | null): string {
  if (draft === null) return ct("prompt.draft");
  if (step === "companies") return ct("prompt.companies");
  if (step === "review") return ct("prompt.review", { name: draft.name });
  return ct("prompt.finish", { name: draft.name });
}

export function StepHelp({ step, draft }: { step: StepId; draft: Schemas.Campaign | null }) {
  const [what, why, first, second, third] = GUIDE[step];
  return (
    <>
      <GuidePanel
        id="campaign-wizard"
        title={ct("guide.title")}
        what={ct(what)}
        why={ct(why)}
        steps={[ct(first), ct(second), ct(third)]}
        href={GUIDES.about}
      />
      <AgentPrompt prompt={stepPrompt(step, draft)} headingLevel={2} />
    </>
  );
}
