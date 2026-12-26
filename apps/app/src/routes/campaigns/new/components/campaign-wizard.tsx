/**
 * The new campaign wizard (T-093, CR-114; boards CampaignWizard,
 * TabletWizard and MobileWizard): reads the draft and what a campaign is
 * made of, works out which steps are done, and shows the one asked for in
 * the address when it may open, else the first not done. Every step that
 * changes the draft saves it before moving on; launching stays a person's
 * click on the review, after a confirmation.
 */
import type { Schemas } from "@ce/client";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { Button, Loading, Notice } from "@ce/ui";
import { useHolds } from "../../../../lib/access.ts";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { canOpen, resumeAt, stepBefore } from "../../../../components/wizard/steps.ts";
import { WizardFrame } from "../../../../components/wizard/wizard-frame.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { useCampaignChanges, useCampaignParts, useCampaigns } from "../../queries.ts";
import { useCompanies, useDraft } from "../queries.ts";
import { CompaniesStep } from "./companies-step.tsx";
import { StepHelp, stepPrompt } from "./help.tsx";
import { MailboxesStep } from "./mailboxes-step.tsx";
import { ct } from "./messages.ts";
import { OfferStep, PersonaStep } from "./offer-persona-steps.tsx";
import { ReviewStep } from "./review-step.tsx";
import { SequenceStep } from "./sequence-step.tsx";
import type { StepId } from "./step-ids.ts";
import { campaignSteps } from "./steps.ts";
import { BackLink } from "../../../../components/layout/page-header.tsx";

export interface WizardSearch {
  draft?: string | undefined;
  offer?: string | undefined;
  persona?: string | undefined;
  step?: StepId | undefined;
}

export interface CampaignWizardProps {
  search: WizardSearch;
  /** Moves the wizard: a new address, kept in the browser's history. */
  go: (next: WizardSearch) => void;
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="ce-app-page">
      <div className="ce-wz__section">
        <BackLink>
          <Link to={APP_ROUTES.campaigns}>{ct("back")}</Link>
        </BackLink>
        {children}
      </div>
    </div>
  );
}

/**
 * The personas to pick from for the offer: those written for it first, then
 * those written for no offer, which suit any (CR-139: hiding them left a new
 * workspace's first persona unpickable).
 */
function personasFor(
  personas: readonly Schemas.PersonaSummary[],
  offerId: string | null,
): Schemas.PersonaSummary[] {
  if (offerId === null) return [...personas];
  return [
    ...personas.filter((persona) => persona.offer?.id === offerId),
    ...personas.filter((persona) => persona.offer === null),
  ];
}

export function CampaignWizard({ search, go }: CampaignWizardProps) {
  const draftRead = useDraft(search.draft);
  const parts = useCampaignParts();
  const campaigns = useCampaigns();
  const companies = useCompanies();
  const changes = useCampaignChanges();
  const may = useHolds(CAMPAIGNS_LAUNCH) !== false;

  // Said at the start, not at the first save (CR-226).
  if (!may)
    return (
      <Shell>
        <Notice>{ct("locked")}</Notice>
      </Shell>
    );

  const reads = [parts.offers, parts.personas, parts.sequences, parts.mailboxes, companies];
  const waiting =
    (search.draft !== undefined && draftRead.isPending) || reads.some((read) => read.isPending);
  if (waiting)
    return (
      <Shell>
        <Loading shape="page" label={ct("loading")} />
      </Shell>
    );
  const failed = [draftRead, ...reads].find((read) => read.isError)?.error ?? null;
  if (failed !== null)
    return (
      <Shell>
        <ApiProblem area="campaigns" error={failed} />
      </Shell>
    );

  const draft = search.draft === undefined ? null : (draftRead.data ?? null);
  if (draft !== null && draft.status !== "draft")
    return (
      <Shell>
        <h1 className="ui-title">{ct("launched.title", { name: draft.name })}</h1>
        <p className="ui-body">{ct("launched.text")}</p>
        <span>
          <Button asChild variant="primary">
            <Link to={APP_ROUTES.campaign} params={{ id: draft.id }}>
              {ct("launched.open")}
            </Link>
          </Button>
        </span>
      </Shell>
    );

  const companyPage = companies.data;
  const steps = campaignSteps({
    draft,
    offerId: search.offer,
    personaId: search.persona,
    companies: companyPage?.items.length,
  });
  const wanted = search.step;
  const current: StepId =
    wanted !== undefined && canOpen(steps, wanted) ? wanted : (resumeAt(steps) ?? "offer");
  const open = (step: StepId, extra: WizardSearch = {}) => {
    go({ ...search, ...extra, step });
  };
  const before = stepBefore(steps, current);
  const back =
    before === undefined
      ? null
      : () => {
          open(before);
        };
  const offerId = search.offer ?? draft?.offer?.id ?? null;
  const personaId = search.persona ?? draft?.persona.id ?? null;
  const offers = parts.offers.data?.items ?? [];
  const personas = parts.personas.data?.items ?? [];
  const common = { steps, current, back };

  let body;
  if (current === "offer")
    body = (
      <OfferStep
        {...common}
        offers={offers}
        chosen={offerId}
        onContinue={(offer) => {
          open("persona", { offer });
        }}
      />
    );
  else if (current === "persona")
    body = (
      <PersonaStep
        {...common}
        personas={personasFor(personas, offerId)}
        offerId={offerId}
        offerName={offers.find((offer) => offer.id === offerId)?.name ?? null}
        chosen={personaId}
        draft={draft}
        changes={changes}
        onContinue={(persona) => {
          open("sequence", { persona });
        }}
      />
    );
  else if (current === "sequence")
    body = (
      <SequenceStep
        {...common}
        sequences={parts.sequences.data?.items ?? []}
        campaigns={campaigns.data?.items ?? []}
        draft={draft}
        offerId={offerId}
        personaId={personaId}
        offerName={offers.find((offer) => offer.id === offerId)?.name ?? null}
        personaName={personas.find((persona) => persona.id === personaId)?.name ?? null}
        changes={changes}
        onSaved={(id) => {
          go({ draft: id, step: "mailboxes" });
        }}
      />
    );
  else if (draft === null) body = null;
  else if (current === "mailboxes")
    body = (
      <MailboxesStep
        {...common}
        draft={draft}
        mailboxes={parts.mailboxes.data?.items ?? []}
        changes={changes}
        onSaved={() => {
          open("companies");
        }}
      />
    );
  else if (current === "companies")
    body = (
      <CompaniesStep
        {...common}
        count={companyPage?.items.length ?? 0}
        more={(companyPage?.nextCursor ?? null) !== null}
        personaName={draft.persona.name}
        personaId={draft.persona.id}
        onContinue={() => {
          open("review");
        }}
      />
    );
  else
    body = (
      <ReviewStep
        {...common}
        draft={draft}
        mailboxes={parts.mailboxes.data?.items ?? []}
        companies={companyPage?.items.length ?? 0}
        changes={changes}
        onChange={(step) => {
          open(step);
        }}
      />
    );

  return (
    <WizardFrame
      name={ct("name")}
      status={draft === null ? ct("status.new") : ct("status.draft", { name: draft.name })}
      closeTo={APP_ROUTES.campaigns}
      steps={steps}
      current={current}
      onOpen={(step) => {
        open(step);
      }}
      help={<StepHelp step={current} draft={draft} />}
      prompt={stepPrompt(current, draft)}
    >
      {body}
    </WizardFrame>
  );
}
