/**
 * The new campaign wizard's fourth question (T-093; board CampaignWizard,
 * "Mailboxes and limits"): which mailboxes it sends from, and the footer
 * every email ends with (the postal address and the opt-out line), both
 * launch checks (AC-F042-1). Saved to the draft before moving on.
 */
import type { Schemas } from "@ce/client";
import { Button, Field, Input, TextLink } from "@ce/ui";
import { CheckCards } from "@ce/ui/patterns";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { TwoWays } from "../../../../components/guide/two-ways.tsx";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import { useSendingLimits } from "../../../settings/sending/queries.ts";
import { lw } from "../../components/messages.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { CampaignChanges } from "../../queries.ts";
import { mailboxLine } from "./labels.ts";
import { ct } from "./messages.ts";
import type { StepProps } from "./step-props.ts";

const SENDS: ReadonlySet<Schemas.Mailbox["status"]> = new Set(["connected", "degraded"]);

export interface MailboxesStepProps extends StepProps {
  draft: Schemas.Campaign;
  mailboxes: readonly Schemas.Mailbox[];
  changes: CampaignChanges;
  onSaved: () => void;
}

export function MailboxesStep({ draft, mailboxes, changes, onSaved, ...step }: MailboxesStepProps) {
  const navigate = useNavigate();
  const limits = useSendingLimits();
  const [pool, setPool] = useState<string[]>([...draft.mailboxIds]);
  const [postal, setPostal] = useState(draft.footer?.postalAddress ?? "");
  const [optOut, setOptOut] = useState(
    draft.footer?.optOutLine ?? lw("campaigns.rules.optOutDefault"),
  );
  const shown = mailboxes.filter((each) => SENDS.has(each.status) || pool.includes(each.id));
  const busy = changes.update.isPending;
  const ready = pool.length > 0 && postal.trim() !== "" && optOut.trim() !== "";

  const save = (then: () => void) => {
    changes.update.mutate(
      {
        path: { id: draft.id },
        body: {
          mailboxIds: pool,
          footer:
            postal.trim() === "" || optOut.trim() === ""
              ? null
              : { postalAddress: postal.trim(), optOutLine: optOut.trim() },
        },
      },
      { onSuccess: then },
    );
  };

  return (
    <WizardQuestion
      {...step}
      title={ct("mailboxes.title")}
      text={
        limits === undefined ? ct("mailboxes.pick") : ct("mailboxes.text", { cap: limits.dailyCap })
      }
      footer={
        <WizardFooter
          onBack={step.back}
          later={
            <Button
              disabled={busy}
              onClick={() => {
                save(() => void navigate({ to: "/campaigns/$id", params: { id: draft.id } }));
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
              {busy ? ct("saving") : ct("mailboxes.continue")}
            </Button>
          }
        />
      }
    >
      <ApiProblem area="campaigns" error={changes.update.error} />
      {shown.length === 0 ? (
        <TwoWays
          title={ct("mailboxes.emptyTitle")}
          text={ct("mailboxes.emptyText")}
          action={
            <Button asChild variant="primary">
              <Link to="/mailboxes/connect">{ct("mailboxes.connect")}</Link>
            </Button>
          }
          prompt={ct("prompt.mailbox")}
        />
      ) : (
        <>
          <CheckCards
            legend={lw("campaigns.rules.sendFrom")}
            values={pool}
            onChange={setPool}
            options={shown.map((each) => ({
              value: each.id,
              title: each.address,
              detail: mailboxLine(each),
            }))}
          />
          {shown.some((each) => pool.includes(each.id) && each.visibility !== "shared") ? (
            <p className="ui-small">{lw("campaigns.rules.personalHint")}</p>
          ) : null}
          <TextLink asChild standalone>
            <Link to="/mailboxes/connect">{ct("mailboxes.another")}</Link>
          </TextLink>
        </>
      )}
      <div className="ce-wz__section">
        <h2 className="ui-heading">{ct("mailboxes.footer")}</h2>
        <Field label={lw("campaigns.rules.postalAddress")} hint={lw("campaigns.rules.postalHint")}>
          <Input
            value={postal}
            autoComplete="street-address"
            onChange={(event) => {
              setPostal(event.target.value);
            }}
          />
        </Field>
        <Field label={lw("campaigns.rules.optOut")}>
          <Input
            value={optOut}
            onChange={(event) => {
              setOptOut(event.target.value);
            }}
          />
        </Field>
      </div>
    </WizardQuestion>
  );
}
