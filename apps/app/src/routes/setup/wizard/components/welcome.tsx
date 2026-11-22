/**
 * Welcome (T-091, CR-114; board AdminWelcome): what setup does, its six
 * steps and about how long, and what to have open. Shown until the setup
 * code is accepted, and only before anything is done.
 */
import { Button, Icon, type IconName, TextLink } from "@ce/ui";
import { WizardHeader } from "./frame.tsx";
import { BUILDBASE_SITE, CLOUDFLARE_DASHBOARD } from "./links.ts";
import { wt, type WizardKey } from "./messages.ts";
import { STEPS } from "./steps.ts";
import { t } from "../../../../messages/index.ts";

interface NeedItem {
  icon: IconName;
  title: WizardKey;
  text: WizardKey;
  link?: { href: string; label: WizardKey };
}

const NEEDS: readonly NeedItem[] = [
  {
    icon: "keys",
    title: "welcome.cloudflare.title",
    text: "welcome.cloudflare.text",
    link: { href: CLOUDFLARE_DASHBOARD, label: "welcome.cloudflare.link" },
  },
  {
    icon: "personas",
    title: "welcome.buildbase.title",
    text: "welcome.buildbase.text",
    link: { href: BUILDBASE_SITE, label: "welcome.buildbase.link" },
  },
  { icon: "mailboxes", title: "welcome.later.title", text: "welcome.later.text" },
];

export function Welcome({ onStart }: { onStart: () => void }) {
  return (
    <div className="ce-wizard">
      <WizardHeader where={wt("header.label")} />
      <div className="ce-wizard__page">
        <div className="ce-wizard__intro">
          <span className="ui-label ce-wizard__kicker">{wt("welcome.kicker")}</span>
          <h1 className="ui-display">{wt("welcome.title")}</h1>
          <p className="ui-body ce-wizard__why">{wt("welcome.text")}</p>
        </div>

        <section className="ce-wizard__section" aria-labelledby="ce-wizard-need">
          <h2 id="ce-wizard-need" className="ui-heading">
            {wt("welcome.need")}
          </h2>
          <ul className="ce-wizard__list">
            {NEEDS.map((need) => (
              <li key={need.title}>
                <span className="ce-wizard__icon" aria-hidden="true">
                  <Icon name={need.icon} />
                </span>
                <span className="ce-wizard__list-text">
                  <strong className="ui-label">{wt(need.title)}</strong>
                  <span className="ui-small ce-wizard__muted">{wt(need.text)}</span>
                </span>
                {need.link === undefined ? null : (
                  <TextLink
                    standalone
                    size="body"
                    href={need.link.href}
                    external
                    externalHint={t("link.newTab")}
                  >
                    {wt(need.link.label)}
                  </TextLink>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="ce-wizard__section" aria-labelledby="ce-wizard-next">
          <h2 id="ce-wizard-next" className="ui-heading">
            {wt("welcome.next")}
          </h2>
          <ol className="ce-wizard__grid">
            {STEPS.map((step, index) => (
              <li key={step}>
                <strong className="ui-label">
                  {`${String(index + 1)}. ${wt(`welcome.step.${step}.title`)}`}
                </strong>
                <span className="ui-small ce-wizard__muted">{wt(`welcome.step.${step}.text`)}</span>
              </li>
            ))}
          </ol>
        </section>

        <div className="ce-wizard__start">
          <Button variant="primary" size="lg" onClick={onStart}>
            {wt("welcome.start")}
          </Button>
          <span className="ui-small ce-wizard__muted">{wt("welcome.safe")}</span>
        </div>
      </div>
    </div>
  );
}
