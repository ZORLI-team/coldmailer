/**
 * The new campaign wizard's last step (T-093; board Patterns: "the last
 * step is a review page that lists everything before the primary action"):
 * the draft as the server has it, each part with Change, its launch checks
 * (AC-F042-1), and Launch campaign, which stays off until every check passes
 * and asks before it starts. Nothing launches without that click; Save and
 * finish later keeps the draft and opens its screen.
 */
import type { Schemas } from "@ce/client";
import { Button, toast } from "@ce/ui";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { APP_ROUTES } from "@ce/core/app-routes";
import { ConfirmDialog } from "../../../../components/confirm-dialog.tsx";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import { sqw } from "../../../sequences/components/messages.ts";
import { lw } from "../../components/messages.ts";
import { LaunchChecks } from "../../components/launch-checks.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { CampaignChanges } from "../../queries.ts";
import { ct } from "./messages.ts";
import type { StepId } from "./step-ids.ts";
import type { StepProps } from "./step-props.ts";

export interface ReviewStepProps extends StepProps {
  draft: Schemas.Campaign;
  mailboxes: readonly Schemas.Mailbox[];
  companies: number;
  changes: CampaignChanges;
  onChange: (step: StepId) => void;
}

interface Line {
  step: StepId;
  label: string;
  value: string;
}

export function ReviewStep({
  draft,
  mailboxes,
  companies,
  changes,
  onChange,
  ...step
}: ReviewStepProps) {
  const navigate = useNavigate();
  const [asking, setAsking] = useState(false);
  const addressOf = (id: string) =>
    mailboxes.find((each) => each.id === id)?.address ?? sqw("sequences.enrolments.mailboxGone");
  const unnamed = ct("persona.unnamed");
  const lines: Line[] = [
    { step: "sequence", label: ct("review.name"), value: draft.name },
    { step: "offer", label: ct("review.offer"), value: draft.offer?.name ?? ct("review.none") },
    {
      step: "persona",
      label: ct("review.persona"),
      value: ct("review.version", {
        name: draft.persona.name ?? unnamed,
        version: draft.persona.version,
      }),
    },
    {
      step: "sequence",
      label: ct("review.sequence"),
      value: draft.sequence.name ?? unnamed,
    },
    {
      step: "mailboxes",
      label: ct("review.mailboxes"),
      value:
        draft.mailboxIds.length === 0
          ? ct("review.none")
          : draft.mailboxIds.map(addressOf).join(", "),
    },
    {
      step: "mailboxes",
      label: ct("review.footer"),
      value:
        draft.footer?.postalAddress ??
        ct(
          draft.checks.some((each) => each.key === "footer" && each.ok)
            ? "review.footerShared"
            : "review.none",
        ),
    },
    {
      step: "companies",
      label: ct("review.companies"),
      value: companies === 0 ? ct("companies.none") : ct("review.companiesHere"),
    },
  ];
  const busy = changes.launch.isPending;
  const launch = () => {
    changes.launch.mutate(
      { path: { id: draft.id } },
      {
        onSettled: () => {
          setAsking(false);
        },
        onSuccess: () => {
          toast(lw("campaigns.launched", { name: draft.name }));
          void navigate({ to: APP_ROUTES.campaign, params: { id: draft.id } });
        },
      },
    );
  };

  return (
    <WizardQuestion
      {...step}
      title={ct("review.title")}
      text={ct("review.text")}
      footer={
        <WizardFooter
          onBack={step.back}
          later={
            <Button asChild>
              <Link to={APP_ROUTES.campaign} params={{ id: draft.id }}>
                {ct("later")}
              </Link>
            </Button>
          }
          primary={
            <Button
              variant="primary"
              disabled={!draft.ready || busy}
              onClick={() => {
                setAsking(true);
              }}
            >
              {lw(CAMPAIGNS_LAUNCH)}
            </Button>
          }
        />
      }
    >
      <ul className="ce-wz-review" aria-label={ct("review.label")}>
        {lines.map((line) => (
          <li key={line.label}>
            <span className="ce-wz-review__text">
              <span className="ui-label ce-wz__muted">{line.label}</span>
              <span className="ui-body">{line.value}</span>
            </span>
            <Button
              variant="quiet"
              aria-label={ct("review.change", { part: line.label })}
              onClick={() => {
                onChange(line.step);
              }}
            >
              {ct("review.changeShort")}
            </Button>
          </li>
        ))}
      </ul>
      <LaunchChecks campaign={draft} addressOf={addressOf} />
      <ApiProblem area="campaigns" error={changes.launch.error} />
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={ct("review.confirmTitle", { name: draft.name })}
        text={ct("review.confirmText")}
        confirmLabel={lw(CAMPAIGNS_LAUNCH)}
        busy={busy}
        onConfirm={launch}
      />
    </WizardQuestion>
  );
}
