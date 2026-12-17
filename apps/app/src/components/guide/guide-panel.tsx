/**
 * The guide panel (T-092, CR-114; board Patterns): what this is, why it
 * matters, three short steps and a link to the full guide. A person can
 * fold it away; the choice is remembered in this browser, per guide. It sits
 * in a page's help (src/components/layout/page-with-help.tsx).
 */
import { Button, Icon, TextLink } from "@ce/ui";
import { useId, useState } from "react";
import { gt } from "./messages.ts";
import "../../styles/screens/guide.css";
import { t } from "../../messages/index.ts";

export interface GuidePanelProps {
  /** Names the remembered choice, one per guide. */
  id: string;
  title: string;
  what: string;
  why: string;
  steps: readonly [string, string, string];
  /** The full guide. */
  href: string;
}

const FOLDED = "folded";

function storageKey(id: string): string {
  return `ce-guide-${id}`;
}

function readFolded(id: string): boolean {
  try {
    return window.localStorage.getItem(storageKey(id)) === FOLDED;
  } catch {
    return false;
  }
}

function saveFolded(id: string, folded: boolean): void {
  try {
    if (folded) window.localStorage.setItem(storageKey(id), FOLDED);
    else window.localStorage.removeItem(storageKey(id));
  } catch {
    // Storage can be off (a private window); the panel still folds for this visit.
  }
}

export function GuidePanel({ id, title, what, why, steps, href }: GuidePanelProps) {
  const [folded, setFolded] = useState(() => readFolded(id));
  const bodyId = useId();
  const titleId = useId();
  return (
    <section className="ce-guide" aria-labelledby={titleId}>
      <div className="ce-guide__head">
        <h2 id={titleId} className="ui-heading">
          {title}
        </h2>
        <Button
          variant="quiet"
          aria-expanded={!folded}
          aria-label={`${gt(folded ? "panel.show" : "panel.hide")} ${title}`}
          aria-controls={bodyId}
          onClick={() => {
            saveFolded(id, !folded);
            setFolded(!folded);
          }}
        >
          <Icon name="openMenu" className={folded ? undefined : "ce-guide__open"} />
          {gt(folded ? "panel.show" : "panel.hide")}
        </Button>
      </div>
      <div id={bodyId} className="ce-guide__body" hidden={folded}>
        <h3 className="ui-label">{gt("panel.what")}</h3>
        <p className="ui-body">{what}</p>
        <h3 className="ui-label">{gt("panel.why")}</h3>
        <p className="ui-body">{why}</p>
        <h3 className="ui-label">{gt("panel.steps")}</h3>
        <ol className="ui-body ce-guide__steps">
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <TextLink standalone size="label" href={href} external externalHint={t("link.newTab")}>
          {gt("panel.more")}
        </TextLink>
      </div>
    </section>
  );
}
