/**
 * Home's help (T-092): how sending works, as a guide panel, and the guides
 * in the project's documentation that the steps lean on.
 */
import { TextLink } from "@ce/ui";
import { GuidePanel } from "../../../components/guide/guide-panel.tsx";
import { GUIDES } from "../../../components/guide/links.ts";
import { ht, type HomeKey } from "./messages.ts";
import { t } from "../../../messages/index.ts";

const LIST: readonly (readonly [HomeKey, string])[] = [
  ["guides.start", GUIDES.gettingStarted],
  ["guides.agent", GUIDES.workingWithAgent],
  ["guides.domains", GUIDES.domains],
  ["guides.google", GUIDES.google],
  ["guides.microsoft", GUIDES.microsoft],
];

export function HomeGuide() {
  return (
    <GuidePanel
      id="home"
      title={ht("guide.title")}
      what={ht("guide.what")}
      why={ht("guide.why")}
      steps={[ht("guide.step1"), ht("guide.step2"), ht("guide.step3")]}
      href={GUIDES.about}
    />
  );
}

export function GuidesList() {
  return (
    <section className="ce-home-guides" aria-labelledby="home-guides">
      <h2 id="home-guides" className="ui-heading">
        {ht("guides")}
      </h2>
      <ul>
        {LIST.map(([label, href]) => (
          <li key={label}>
            <TextLink standalone size="body" href={href} external externalHint={t("link.newTab")}>
              {ht(label)}
            </TextLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
