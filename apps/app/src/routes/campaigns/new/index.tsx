/**
 * `/campaigns/new` (F-042; T-053, redone as a wizard in T-093, CR-114):
 * a new campaign step by step: offer, persona, sequence, mailboxes and
 * companies, then a review where a person launches it. It is saved as a
 * draft once it has a persona and a sequence; `draft` names it from then on,
 * so the wizard resumes from the server, at the first step not done. Before
 * that, the offer and persona picked so far are kept in the address. An
 * agent's draft opens here at its first unfinished step.
 */
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { CampaignWizard, type WizardSearch } from "./components/campaign-wizard.tsx";
import { STEP_IDS } from "./components/step-ids.ts";

const searchSchema = z.object({
  draft: z.string().optional().catch(undefined),
  offer: z.string().optional().catch(undefined),
  persona: z.string().optional().catch(undefined),
  step: z.enum(STEP_IDS).optional().catch(undefined),
});

export const Route = createFileRoute("/campaigns/new/")({
  validateSearch: searchSchema,
  component: NewCampaignScreen,
});

function NewCampaignScreen() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/campaigns/new/" });
  return (
    <CampaignWizard
      search={search}
      go={(next: WizardSearch) => {
        void navigate({ search: next });
      }}
    />
  );
}
