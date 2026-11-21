/**
 * The wizard pattern (T-093, CR-114; boards Patterns, CampaignWizard,
 * MailboxWizard, TabletWizard and MobileWizard), inside the app's shell:
 * a head with Close, the wizard's name and where it is saved, and the way to
 * let an agent do it; the steps (across the top on a desktop, a progress bar
 * below 1200 px); one question per step with a guide column beside it on a
 * desktop (below 1200 px the guide opens from Help, and the agent's prompt
 * follows the question); and a footer with Back, Save draft and the one
 * primary action, which sticks to the bottom of a phone or tablet.
 */
import { Button, Icon, Sheet, SheetContent } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { AGENT_PATH } from "../layout/app-nav.tsx";
import { useViewport } from "../layout/viewport.ts";
import { zt } from "./messages.ts";
import { StepList, StepProgress, type StepNavProps } from "./step-nav.tsx";
import { numberOf } from "./steps.ts";
import "./wizard.css";

export interface WizardFrameProps<Id extends string> extends StepNavProps<Id> {
  /** "New campaign". */
  name: string;
  /** Where the work is kept, such as "Saved as a draft". */
  status?: string | null;
  /** Where Close goes. */
  closeTo: "/campaigns" | "/mailboxes";
  /** The guide for this step: a column on a desktop, the Help sheet below. */
  help: ReactNode;
  /** The agent's prompt for this step, under the question below 1200 px. */
  prompt?: ReactNode;
  /** The question, its choices and its footer (WizardQuestion). */
  children: ReactNode;
}

export function WizardFrame<Id extends string>({
  name,
  status,
  closeTo,
  help,
  prompt,
  children,
  ...nav
}: WizardFrameProps<Id>) {
  const viewport = useViewport();
  const desktop = viewport === "desktop";
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <div className="ce-wz" data-shape={viewport}>
      <div className="ce-wz__head">
        <Button asChild variant="quiet">
          <Link to={closeTo}>
            <Icon name="close" />
            {zt("close")}
          </Link>
        </Button>
        <p className="ce-wz__name">
          <span className="ui-heading">{name}</span>
          {status === null || status === undefined ? null : (
            <span className="ui-small ce-wz__muted">{status}</span>
          )}
        </p>
        {desktop ? (
          <Button asChild>
            <Link to={AGENT_PATH}>{zt("agent")}</Link>
          </Button>
        ) : (
          <Button
            variant="quiet"
            aria-haspopup="dialog"
            aria-label={zt("help.label")}
            onClick={() => {
              setHelpOpen(true);
            }}
          >
            <Icon name="information" />
            {zt("help")}
          </Button>
        )}
      </div>
      {desktop ? (
        <nav className="ce-wz__nav" aria-label={zt("steps")}>
          <StepList {...nav} />
        </nav>
      ) : (
        <StepProgress {...nav} />
      )}
      <div className="ce-wz__body">
        <div className="ce-wz__main">
          {children}
          {desktop ? null : prompt}
        </div>
        {desktop ? (
          <aside className="ce-wz__aside" aria-label={zt("help")}>
            {help}
          </aside>
        ) : null}
      </div>
      {desktop ? null : (
        <Sheet open={helpOpen} onOpenChange={setHelpOpen}>
          <SheetContent title={zt("help")} closeLabel={zt("close")}>
            <div className="ce-wz__sheet">{help}</div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}

export interface WizardQuestionProps<Id extends string> {
  steps: StepNavProps<Id>["steps"];
  current: Id;
  /** The question, as the page's one h1. */
  title: string;
  /** Why it is asked, in a line. */
  text?: ReactNode;
  children?: ReactNode;
  /** WizardFooter. */
  footer: ReactNode;
}

/** One step: "Step 2 of 5", the question, why it matters, its choices and the footer. */
export function WizardQuestion<Id extends string>({
  steps,
  current,
  title,
  text,
  children,
  footer,
}: WizardQuestionProps<Id>) {
  return (
    <section className="ce-wz__question" aria-labelledby="ce-wz-title">
      <div className="ce-wz__intro">
        <span className="ui-label ce-wz__muted">
          {zt("step.of", { number: numberOf(steps, current), total: steps.length })}
        </span>
        <h1 id="ce-wz-title" className="ui-display">
          {title}
        </h1>
        {text === undefined ? null : <p className="ui-body ce-wz__muted">{text}</p>}
      </div>
      {children}
      <footer className="ce-wz__foot">{footer}</footer>
    </section>
  );
}

export interface WizardFooterProps {
  /** Back to the step before; none on the first step. */
  onBack?: (() => void) | null;
  /** "Save and finish later", when there is something to keep. */
  later?: ReactNode;
  /** The one primary action. */
  primary: ReactNode;
}

/** Back (quiet) at the left; Save draft and the primary action at the right. */
export function WizardFooter({ onBack, later, primary }: WizardFooterProps) {
  return (
    <>
      {onBack === null || onBack === undefined ? (
        <span />
      ) : (
        <Button variant="quiet" onClick={onBack}>
          {zt("back")}
        </Button>
      )}
      <span className="ce-wz__foot-end">
        {later}
        {primary}
      </span>
    </>
  );
}
