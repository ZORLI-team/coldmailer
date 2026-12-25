/**
 * The new campaign wizard's third question (T-093; board CampaignWizard):
 * which sequence it runs (one no other campaign runs), and its name. Here
 * the draft is saved for the first time (`POST /v1/campaigns`); from then on
 * the address names the draft and the wizard resumes from the server.
 */
import type { Schemas } from "@ce/client";
import { Button, Field, Input, toast } from "@ce/ui";
import { ChoiceCards } from "@ce/ui/patterns";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { TwoWays } from "../../../../components/guide/two-ways.tsx";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { CampaignChanges } from "../../queries.ts";
import { ct } from "./messages.ts";
import type { StepProps } from "./step-props.ts";
import { suggestedName } from "./steps.ts";

export interface SequenceStepProps extends StepProps {
  sequences: readonly Schemas.SequenceSummary[];
  /** The workspace's campaigns, to say which sequences another one already runs. */
  campaigns: readonly Schemas.CampaignSummary[];
  draft: Schemas.Campaign | null;
  offerId: string | null;
  personaId: string | null;
  offerName: string | null;
  personaName: string | null;
  changes: CampaignChanges;
  /** The draft is saved: the wizard moves on, naming it. */
  onSaved: (draftId: string) => void;
}

export function SequenceStep({
  sequences,
  campaigns,
  draft,
  offerId,
  personaId,
  offerName,
  personaName,
  changes,
  onSaved,
  ...step
}: SequenceStepProps) {
  const navigate = useNavigate();
  const [picked, setPicked] = useState<string | null>(draft?.sequence.id ?? null);
  const [name, setName] = useState(draft?.name ?? suggestedName(offerName, personaName));
  const runningIn = new Map(
    campaigns
      .filter((each) => each.id !== draft?.id && each.status !== "archived")
      .map((each) => [each.sequence.id, each.name]),
  );
  const value = sequences.some((each) => each.id === picked) ? picked : null;
  const busy = changes.create.isPending || changes.update.isPending;
  const ready = value !== null && name.trim() !== "" && personaId !== null;

  const save = (then: (draftId: string) => void) => {
    if (value === null || personaId === null) return;
    if (draft === null) {
      changes.create.mutate(
        {
          body: {
            name: name.trim(),
            personaId,
            ...(offerId === null ? {} : { offerId }),
            sequenceId: value,
            mailboxIds: [],
            subjects: [],
          },
        },
        {
          onSuccess: (campaign) => {
            toast(ct("saved", { name: campaign.name }));
            then(campaign.id);
          },
        },
      );
      return;
    }
    const body = {
      ...(name.trim() === draft.name ? {} : { name: name.trim() }),
      ...(value === draft.sequence.id ? {} : { sequenceId: value }),
    };
    if (Object.keys(body).length === 0) {
      then(draft.id);
      return;
    }
    changes.update.mutate(
      { path: { id: draft.id }, body },
      {
        onSuccess: () => {
          then(draft.id);
        },
      },
    );
  };

  return (
    <WizardQuestion
      {...step}
      title={ct("sequence.title")}
      text={ct("sequence.text")}
      footer={
        <WizardFooter
          onBack={step.back}
          later={
            <Button
              disabled={!ready || busy}
              onClick={() => {
                save((id) => void navigate({ to: APP_ROUTES.campaign, params: { id } }));
              }}
            >
              {ct("later")}
            </Button>
          }
          primary={
            <Button
              busy={busy}
              variant="primary"
              disabled={!ready || busy}
              onClick={() => {
                save(onSaved);
              }}
            >
              {busy ? ct("saving") : ct("sequence.continue")}
            </Button>
          }
        />
      }
    >
      <ApiProblem area="campaigns" error={changes.create.error ?? changes.update.error} />
      {sequences.length === 0 ? (
        <TwoWays
          title={ct("sequence.emptyTitle")}
          text={ct("sequence.emptyText")}
          action={
            <Button asChild variant="primary">
              <Link to={APP_ROUTES.newSequence}>{ct("sequence.write")}</Link>
            </Button>
          }
          prompt={ct("prompt.sequence")}
        />
      ) : (
        <ChoiceCards
          legend={ct("sequence.legend")}
          hideLegend
          value={value}
          onChange={setPicked}
          options={sequences.map((each) => {
            const other = runningIn.get(each.id);
            return {
              value: each.id,
              title: each.name,
              detail:
                other === undefined
                  ? ct("version", { version: each.version })
                  : ct("sequence.taken", { campaign: other }),
              disabled: other !== undefined,
            };
          })}
        />
      )}
      <Field label={ct("sequence.name")} hint={ct("sequence.nameHint")}>
        <Input
          value={name}
          required
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </Field>
    </WizardQuestion>
  );
}
