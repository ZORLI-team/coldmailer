/**
 * The new campaign wizard's first two questions (T-093; board
 * CampaignWizard): which offer it sells, then who it writes to (the
 * personas written for that offer, then those written for none, at their
 * current version). With none
 * yet, each offers both ways: write one here, or ask an agent.
 */
import type { Schemas } from "@ce/client";
import { Button, TextLink } from "@ce/ui";
import { ChoiceCards } from "@ce/ui/patterns";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { TwoWays } from "../../../../components/guide/two-ways.tsx";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { CampaignChanges } from "../../queries.ts";
import { ct } from "./messages.ts";
import type { StepProps } from "./step-props.ts";

export function OfferStep({
  offers,
  chosen,
  onContinue,
  ...step
}: StepProps & {
  offers: readonly Schemas.OfferSummary[];
  chosen: string | null;
  onContinue: (offerId: string) => void;
}) {
  const [picked, setPicked] = useState(chosen);
  const value = offers.some((offer) => offer.id === picked) ? picked : null;
  return (
    <WizardQuestion
      {...step}
      title={ct("offer.title")}
      text={ct("offer.text")}
      footer={
        <WizardFooter
          onBack={step.back}
          primary={
            <Button
              variant="primary"
              disabled={value === null}
              onClick={() => {
                if (value !== null) onContinue(value);
              }}
            >
              {ct("offer.continue")}
            </Button>
          }
        />
      }
    >
      {offers.length === 0 ? (
        <TwoWays
          title={ct("offer.emptyTitle")}
          text={ct("offer.emptyText")}
          action={
            <Button asChild variant="primary">
              <Link to={APP_ROUTES.newOffer}>{ct("offer.write")}</Link>
            </Button>
          }
          prompt={ct("prompt.offer")}
        />
      ) : (
        <ChoiceCards
          legend={ct("offer.legend")}
          hideLegend
          value={value}
          onChange={setPicked}
          options={offers.map((offer) => ({
            value: offer.id,
            title: offer.name,
            detail: ct("version", { version: offer.version }),
          }))}
        />
      )}
    </WizardQuestion>
  );
}

export function PersonaStep({
  personas,
  offerId,
  offerName,
  chosen,
  draft,
  changes,
  onContinue,
  ...step
}: StepProps & {
  personas: readonly Schemas.PersonaSummary[];
  /** The offer picked in the step before; a persona written for no offer keeps it. */
  offerId: string | null;
  offerName: string | null;
  chosen: string | null;
  draft: Schemas.Campaign | null;
  changes: CampaignChanges;
  onContinue: (personaId: string) => void;
}) {
  const [picked, setPicked] = useState(chosen);
  const value = personas.some((persona) => persona.id === picked) ? picked : null;
  const persona = personas.find((each) => each.id === value);
  const next = () => {
    if (persona === undefined) return;
    const offer = offerId ?? persona.offer?.id ?? null;
    if (
      draft === null ||
      (draft.persona.id === persona.id && (draft.offer?.id ?? null) === offer)
    ) {
      onContinue(persona.id);
      return;
    }
    changes.update.mutate(
      {
        path: { id: draft.id },
        body: { personaId: persona.id, offerId: offer },
      },
      {
        onSuccess: () => {
          onContinue(persona.id);
        },
      },
    );
  };
  return (
    <WizardQuestion
      {...step}
      title={ct("persona.title")}
      text={ct("persona.text")}
      footer={
        <WizardFooter
          onBack={step.back}
          primary={
            <Button
              busy={changes.update.isPending}
              variant="primary"
              disabled={value === null || changes.update.isPending}
              onClick={next}
            >
              {ct("persona.continue")}
            </Button>
          }
        />
      }
    >
      <ApiProblem area="campaigns" error={changes.update.error} />
      {personas.length === 0 ? (
        <TwoWays
          title={
            offerName === null
              ? ct("persona.emptyTitle")
              : ct("persona.emptyFor", { offer: offerName })
          }
          text={ct("persona.emptyText")}
          action={
            <Button asChild variant="primary">
              <Link to={APP_ROUTES.newPersona}>{ct("persona.build")}</Link>
            </Button>
          }
          prompt={ct("prompt.persona")}
        />
      ) : (
        <>
          <ChoiceCards
            legend={ct("persona.legend")}
            hideLegend
            value={value}
            onChange={setPicked}
            options={personas.map((each) => ({
              value: each.id,
              title: each.name,
              detail: ct(each.scope === "shared" ? "persona.detailShared" : "persona.detail", {
                version: each.version,
              }),
            }))}
          />
          <TextLink asChild standalone>
            <Link to={APP_ROUTES.newPersona}>{ct("persona.another")}</Link>
          </TextLink>
        </>
      )}
    </WizardQuestion>
  );
}
