/**
 * The wizard's frame (T-091, CR-114): its header (the wordmark, where setup
 * stands, the self-hosting guide), the steps (a side list on a desktop; a
 * progress bar with the list in an "All steps" disclosure below 1200 px),
 * the step itself with its "Stuck?" help beside or below it, and the footer
 * with Back and the step's one primary action, which stays in reach on a
 * phone.
 */
import { Button, Icon, TextLink, Wordmark } from "@ce/ui";
import { WizardProgress, WizardSteps } from "@ce/ui/patterns";
import type { ReactNode } from "react";
import { useViewport } from "../../../../components/layout/viewport.ts";
import { t } from "../../../../messages/index.ts";
import { GUIDE_URL } from "./links.ts";
import { wt, type WizardKey } from "./messages.ts";
import { canOpen, OPTIONAL, STEPS, type Done, type StepId } from "./steps.ts";
import { useStepFocus } from "../../../../lib/step-focus.ts";
import { usePageTitle } from "../../../../lib/page-title.ts";

const TITLE: Record<StepId, WizardKey> = {
  code: "step.code",
  vault: "step.vault",
  buildbase: "step.buildbase",
  admin: "step.admin",
  webhook: "step.webhook",
  agents: "step.agents",
};

export const stepTitle = (step: StepId) => wt(TITLE[step]);

export interface HeaderProps {
  where: string;
  signedInAs?: string | null;
}

export function WizardHeader({ where, signedInAs }: HeaderProps) {
  return (
    <header className="ce-wizard__head">
      <Wordmark />
      <span className="ui-body ce-wizard__where">{where}</span>
      <span className="ce-wizard__head-end">
        {signedInAs === null || signedInAs === undefined ? null : (
          <span className="ui-small ce-wizard__where">
            {wt("header.signedIn", { name: signedInAs })}
          </span>
        )}
        <TextLink standalone size="body" href={GUIDE_URL} external externalHint={t("link.newTab")}>
          {wt("guide")}
        </TextLink>
      </span>
    </header>
  );
}

interface StepsProps {
  place: StepId;
  done: Done;
  onOpen: (step: StepId) => void;
}

/** The steps for @ce/ui's WizardSteps: which can open, and the words. */
function stepNav({ place, done, onOpen }: StepsProps) {
  return {
    steps: STEPS.map((step) => ({
      id: step,
      title: stepTitle(step),
      done: done[step],
      optional: OPTIONAL.has(step),
      openable: canOpen(step, done),
    })),
    current: place,
    onOpen,
    words: { optional: wt("nav.optional"), done: wt("nav.done") },
  };
}

function Progress(props: StepsProps) {
  return (
    <WizardProgress
      className="ce-wizard__progress"
      {...stepNav(props)}
      text={wt("progress.text", {
        number: STEPS.indexOf(props.place) + 1,
        total: STEPS.length,
        title: stepTitle(props.place),
      })}
      barLabel={wt("progress.label")}
      allLabel={wt("progress.all")}
      navLabel={wt("nav.label")}
    />
  );
}

export interface StepFrameProps extends StepsProps {
  signedInAs?: string | null;
  footer: ReactNode;
  children: ReactNode;
}

/** A step: the header, the steps, the step, and the footer. */
export function StepFrame({ signedInAs, footer, children, ...steps }: StepFrameProps) {
  const viewport = useViewport();
  const where = wt("header.step", {
    number: STEPS.indexOf(steps.place) + 1,
    total: STEPS.length,
  });
  return (
    <div className="ce-wizard">
      <WizardHeader where={where} signedInAs={signedInAs} />
      <div className="ce-wizard__body">
        {viewport === "desktop" ? (
          <nav className="ce-wizard__nav" aria-label={wt("nav.label")}>
            <WizardSteps {...stepNav(steps)} />
          </nav>
        ) : (
          <Progress {...steps} />
        )}
        <div className="ce-wizard__main">{children}</div>
      </div>
      <footer className="ce-wizard__foot">{footer}</footer>
    </div>
  );
}

export interface StepBodyProps {
  title: string;
  text?: ReactNode;
  children?: ReactNode;
  help?: ReactNode;
}

/** The step's title, what it is for, its content, and its help beside it. */
export function StepBody({ title, text, children, help }: StepBodyProps) {
  usePageTitle(title);
  const heading = useStepFocus(title, true);
  return (
    <>
      <section className="ce-wizard__content" aria-labelledby="ce-wizard-title">
        <div className="ce-wizard__intro">
          <h1 id="ce-wizard-title" className="ui-display" ref={heading} tabIndex={-1}>
            {title}
          </h1>
          {text === undefined ? null : <p className="ui-body ce-wizard__why">{text}</p>}
        </div>
        {children}
      </section>
      {help === undefined ? null : <aside className="ce-wizard__aside">{help}</aside>}
    </>
  );
}

export interface HelpItem {
  title: string;
  body: ReactNode;
}

/** "Stuck?": the questions people ask at this step, each opening in place. */
export function StuckPanel({
  items,
  children,
}: {
  items: readonly HelpItem[];
  children?: ReactNode;
}) {
  return (
    <>
      <section className="ce-wizard__help" aria-labelledby="ce-wizard-stuck">
        <h2 id="ce-wizard-stuck" className="ui-heading">
          {wt("stuck")}
        </h2>
        {items.map((item) => (
          <details key={item.title}>
            <summary>{item.title}</summary>
            <div className="ui-small ce-wizard__muted">{item.body}</div>
          </details>
        ))}
      </section>
      {children}
    </>
  );
}

export interface FooterProps {
  onBack?: (() => void) | null;
  hint?: string | null;
  primary: ReactNode;
}

/** Back at the left; a hint and the one primary action at the right. */
export function Footer({ onBack, hint, primary }: FooterProps) {
  return (
    <>
      {onBack === null || onBack === undefined ? null : (
        <Button variant="quiet" onClick={onBack}>
          {wt("back")}
        </Button>
      )}
      <span className="ce-wizard__foot-end">
        {hint === null || hint === undefined ? null : (
          <span className="ui-small ce-wizard__hint">{hint}</span>
        )}
        {primary}
      </span>
    </>
  );
}

export function Check({ children }: { children: ReactNode }) {
  return (
    <span className="ui-body ce-wizard__line ce-wizard__ok" role="status">
      <Icon name="done" />
      <span>{children}</span>
    </span>
  );
}

/** `text` with its `{name}` placeholder drawn as `node` (a name in code type, say). */
export function withNode(text: string, name: string, node: ReactNode) {
  const [before, ...after] = text.split(`{${name}}`);
  return (
    <>
      {before}
      {node}
      {after.join("")}
    </>
  );
}
