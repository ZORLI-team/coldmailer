/**
 * The new campaign wizard's fourth question (T-093; board CampaignWizard,
 * "Mailboxes and limits"): which mailboxes it sends from, and the footer
 * every email ends with (the workspace's, or this campaign's own), both
 * launch checks (AC-F042-1). Saved to the draft before moving on.
 */
import type { Schemas } from "@ce/client";
import { Button, TextLink, toast } from "@ce/ui";
import { CheckCards } from "@ce/ui/patterns";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { MAILBOXES_CONNECT } from "@ce/core/permissions";
import { APP_ROUTES } from "@ce/core/app-routes";
import { TwoWays } from "../../../../components/guide/two-ways.tsx";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import { useSendingLimits } from "../../../settings/sending/queries.ts";
import { CampaignFooterFields, useCampaignFooter } from "../../components/campaign-footer.tsx";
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
  const footer = useCampaignFooter(draft.footer);
  const shown = mailboxes.filter((each) => SENDS.has(each.status) || pool.includes(each.id));
  // Removed, or a teammate's private one: still in the pool, so it can be taken out (CR-226).
  const gone = draft.mailboxIds.filter((id) => !mailboxes.some((each) => each.id === id));
  const busy = changes.update.isPending;
  const ready = pool.some((id) => !gone.includes(id)) && footer.ready;

  /** Half a footer is left out rather than saved as none (CR-226). */
  const save = (then: () => void) => {
    changes.update.mutate(
      {
        path: { id: draft.id },
        body: { mailboxIds: pool, ...(footer.ready ? { footer: footer.value } : {}) },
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
                save(() => {
                  if (!footer.ready && footer.changed) toast(ct("mailboxes.footerLeftOut"));
                  void navigate({ to: APP_ROUTES.campaign, params: { id: draft.id } });
                });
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
      {shown.length + gone.length === 0 ? (
        <TwoWays
          title={ct("mailboxes.emptyTitle")}
          text={ct("mailboxes.emptyText")}
          action={
            <Button asChild variant="primary">
              <Link to={APP_ROUTES.connectMailbox}>{ct(MAILBOXES_CONNECT)}</Link>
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
            options={[
              ...shown.map((each) => ({
                value: each.id,
                title: each.address,
                detail: mailboxLine(each),
              })),
              ...gone.map((id) => ({
                value: id,
                title: lw("campaigns.rules.mailboxGone"),
                detail: ct("mailboxes.goneText"),
              })),
            ]}
          />
          {shown.some((each) => pool.includes(each.id) && each.visibility !== "shared") ? (
            <p className="ui-small">{lw("campaigns.rules.personalHint")}</p>
          ) : null}
          <TextLink asChild standalone>
            <Link to={APP_ROUTES.connectMailbox}>{ct("mailboxes.another")}</Link>
          </TextLink>
        </>
      )}
      <div className="ce-wz__section">
        <h2 className="ui-heading">{ct("mailboxes.footer")}</h2>
        <CampaignFooterFields choice={footer} />
      </div>
    </WizardQuestion>
  );
}
