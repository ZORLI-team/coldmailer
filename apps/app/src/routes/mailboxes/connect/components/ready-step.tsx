/**
 * The connect a mailbox wizard's last step (T-093; board MailboxWizard,
 * "Sending limits"): the mailbox the server saved, how its sending ramps up
 * (RAMP_START_PER_DAY on the first day, RAMP_STEP_PER_DAY more each day, up
 * to DAILY_CAP_WARMED), and what to do next: check its sending domain, use
 * it in a campaign, or connect another.
 */
import { DAILY_CAP_WARMED, RAMP_START_PER_DAY, RAMP_STEP_PER_DAY } from "@ce/core/constants";
import { Button, Skeleton, StatusChip } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import type { WizardStep } from "../../../../components/wizard/steps.ts";
import { WizardFooter, WizardQuestion } from "../../../../components/wizard/wizard-frame.tsx";
import { t } from "../../../../messages/index.ts";
import { useMailboxes } from "../queries.ts";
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
  const mailbox = mailboxes.data?.items.find((each) => each.id === mailboxId);
  return (
    <WizardQuestion
      steps={steps}
      current={current}
      title={
        mailbox === undefined ? mt("ready.title") : mt("ready.named", { address: mailbox.address })
      }
      text={t(reconnected ? "mailboxConnect.reconnected" : "mailboxConnect.done")}
      footer={
        <WizardFooter
          later={<Button onClick={onAnother}>{mt("ready.another")}</Button>}
          primary={
            <Button asChild variant="primary">
              <Link to="/campaigns/new">{mt("ready.campaign")}</Link>
            </Button>
          }
        />
      }
    >
      {mailboxes.isPending ? (
        <Skeleton className="ce-app-skeleton--row" aria-label={t("app.loading")} />
      ) : mailbox === undefined ? null : (
        <p className="ce-wz__row">
          <span className="ui-heading">{mailbox.address}</span>
          <StatusChip tone={mailbox.status === "connected" ? "positive" : "caution"}>
            {t(`mailboxConnect.status.${mailbox.status}`)}
          </StatusChip>
        </p>
      )}
      <section className="ce-wz__section" aria-labelledby="ce-wz-limits">
        <h2 id="ce-wz-limits" className="ui-heading">
          {mt("ready.limits")}
        </h2>
        <p className="ui-body">
          {mt("ready.ramp", {
            start: RAMP_START_PER_DAY,
            step: RAMP_STEP_PER_DAY,
            cap: DAILY_CAP_WARMED,
          })}
        </p>
      </section>
      <ul className="ce-wz-links">
        <li>
          <Link to="/mailboxes/domains" className="ce-wz-link">
            <span className="ce-wz-link__title">{mt("ready.domain")}</span>
            <span className="ui-small ce-wz__muted">{mt("ready.domainText")}</span>
          </Link>
        </li>
        <li>
          <Link to="/mailboxes" className="ce-wz-link">
            <span className="ce-wz-link__title">{mt("ready.all")}</span>
            <span className="ui-small ce-wz__muted">{mt("ready.allText")}</span>
          </Link>
        </li>
      </ul>
    </WizardQuestion>
  );
}
