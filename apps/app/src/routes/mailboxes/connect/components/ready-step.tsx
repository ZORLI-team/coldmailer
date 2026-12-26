/**
 * The connect a mailbox wizard's last step (T-093; board MailboxWizard,
 * "Sending limits"): the mailbox the server saved, how its sending ramps up
 * (the workspace's sending rules), and what to do next: check its sending
 * domain, use it in a campaign, or connect another.
 */
import { Button, Loading, StatusChip } from "@ce/ui";
import { ActionCard, ActionCardGrid } from "@ce/ui/patterns";
import { Link } from "@tanstack/react-router";
import { APP_ROUTES } from "@ce/core/app-routes";
import { useMailboxes } from "../../../../lib/mailboxes.ts";
import type { WizardStep } from "../../../../components/wizard/steps.ts";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import { t } from "../../../../messages/index.ts";
import { useSendingLimits } from "../../../settings/sending/queries.ts";
import { MAILBOX_STATUS } from "./mailbox-status.ts";
import { mt } from "./messages.ts";
import type { StepId } from "./steps.ts";

export interface ReadyStepProps {
  steps: readonly WizardStep<StepId>[];
  current: StepId;
  mailboxId: string;
  reconnected: boolean;
  onAnother: () => void;
}

export function ReadyStep({ steps, current, mailboxId, reconnected, onAnother }: ReadyStepProps) {
  const mailboxes = useMailboxes();
  const limits = useSendingLimits();
  const mailbox = mailboxes.data?.items.find((each) => each.id === mailboxId);
  return (
    <WizardQuestion
      steps={steps}
      current={current}
      title={
        mailbox === undefined ? mt("ready.title") : mt("ready.named", { address: mailbox.address })
      }
      text={mt(reconnected ? "mailboxConnect.reconnected" : "mailboxConnect.done")}
      footer={
        <WizardFooter
          later={<Button onClick={onAnother}>{mt("ready.another")}</Button>}
          primary={
            <Button asChild variant="primary">
              <Link to={APP_ROUTES.newCampaign}>{mt("ready.campaign")}</Link>
            </Button>
          }
        />
      }
    >
      {mailboxes.isPending ? (
        <Loading shape="row" label={t("app.loading")} />
      ) : mailbox === undefined ? null : (
        <p className="ce-wz__row">
          <span className="ui-heading">{mailbox.address}</span>
          <StatusChip tone={MAILBOX_STATUS[mailbox.status].tone}>
            {MAILBOX_STATUS[mailbox.status].label}
          </StatusChip>
        </p>
      )}
      <section className="ce-wz__section" aria-labelledby="ce-wz-limits">
        <h2 id="ce-wz-limits" className="ui-heading">
          {mt("ready.limits")}
        </h2>
        {limits === undefined ? (
          <Loading shape="row" label={t("app.loading")} />
        ) : (
          <p className="ui-body">
            {mt("ready.ramp", {
              start: limits.rampStartPerDay,
              step: limits.rampStepPerDay,
              cap: limits.dailyCap,
            })}
          </p>
        )}
      </section>
      <ActionCardGrid>
        <li>
          <ActionCard asChild title={mt("ready.domain")} detail={mt("ready.domainText")}>
            <Link to={APP_ROUTES.domains} />
          </ActionCard>
        </li>
        <li>
          <ActionCard asChild title={mt("ready.all")} detail={mt("ready.allText")}>
            <Link to={APP_ROUTES.mailboxes} />
          </ActionCard>
        </li>
      </ActionCardGrid>
    </WizardQuestion>
  );
}
