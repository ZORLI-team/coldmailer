/**
 * The wizard's frame (T-091, CR-114): its header (the wordmark, where setup
 * stands, the self-hosting guide), the steps (a side list on a desktop; a
 * progress bar with the list in an "All steps" disclosure below 1200 px),
 * the step itself with its "Stuck?" help beside or below it, and the footer
 * with Back and the step's one primary action, which stays in reach on a
 * phone.
 */
import { Button, Icon } from "@ce/ui";
import type { ReactNode } from "react";
import { useViewport } from "../../../../components/layout/viewport.ts";
import { t } from "../../../../messages/index.ts";
import { GUIDE_URL } from "./links.ts";
import { wt, type WizardKey } from "./messages.ts";
import { canOpen, OPTIONAL, STEPS, type Done, type StepId } from "./steps.ts";

const TITLE: Record<StepId, WizardKey> = {
  code: "step.code",
  vault: "step.vault",
  buildbase: "step.buildbase",
  admin: "step.admin",
  webhook: "step.webhook",
  agents: "step.agents",
};

export const stepTitle = (step: StepId) => wt(TITLE[step]);

function Wordmark() {
  return (
    <span className="ce-wordmark">
      {t("app.name")}
      <sup>{t("app.nameMark")}</sup>
    </span>
  );
}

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
        <a className="ui-body" href={GUIDE_URL} target="_blank" rel="noreferrer">
          {wt("guide")}
        </a>
      </span>
    </header>
  );
}

interface StepsProps {
  place: StepId;
  done: Done;
  onOpen: (step: StepId) => void;
}

function StepItem({ step, place, done, onOpen }: StepsProps & { step: StepId }) {
  const number = STEPS.indexOf(step) + 1;
  const current = step === place;
  const state = done[step] ? "done" : "todo";
  const optional = OPTIONAL.has(step);
  const title = optional ? `${stepTitle(step)} · ${wt("nav.optional")}` : stepTitle(step);
  const mark = (
    <span className="ce-wizard__mark" aria-hidden="true">
      {state === "done" && !current ? <Icon name="done" /> : number}
    </span>
  );
  const common = {
    className: "ce-wizard__step",
    "data-state": state,
    "data-optional": optional,
    "aria-current": current ? ("step" as const) : undefined,
  };
  if (current || !canOpen(step, done))
    return (
      <span {...common}>
        {mark}
        {title}
      </span>
    );
  return (
    <button
      type="button"
      {...common}
      aria-label={state === "done" ? `${title}, ${wt("nav.done")}` : title}
      onClick={() => {
        onOpen(step);
      }}
    >
      {mark}
      {title}
    </button>
  );
}

function StepList(props: StepsProps) {
  return (
    <ol className="ce-wizard__steps">
      {STEPS.map((step) => (
        <li key={step}>
          <StepItem step={step} {...props} />
        </li>
      ))}
    </ol>
  );
}

function Progress(props: StepsProps) {
  const number = STEPS.indexOf(props.place) + 1;
  return (
    <div className="ce-wizard__progress">
      <span className="ui-label">
        {wt("progress.text", {
          number,
          total: STEPS.length,
          title: stepTitle(props.place),
        })}
      </span>
      <div
        className="ce-wizard__bar"
        role="progressbar"
        aria-label={wt("progress.label")}
        aria-valuemin={1}
        aria-valuemax={STEPS.length}
        aria-valuenow={number}
      >
        <div
          className="ce-wizard__bar-fill"
          style={{ width: `${String((number / STEPS.length) * 100)}%` }}
        />
      </div>
      <details className="ce-wizard__more">
        <summary>{wt("progress.all")}</summary>
        <nav aria-label={wt("nav.label")}>
          <StepList {...props} />
        </nav>
      </details>
    </div>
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
            <StepList {...steps} />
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
  return (
    <>
      <section className="ce-wizard__content" aria-labelledby="ce-wizard-title">
        <div className="ce-wizard__intro">
          <h1 id="ce-wizard-title" className="ui-display">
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
