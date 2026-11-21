/**
 * Which found addresses may be enrolled (AC-F039-3): only valid ones unless
 * the workspace accepts risky ones too, and none at free mail services
 * unless it allows them. Each switch saves the `contact_finding` section at
 * once.
 */
import { Switch } from "@ce/ui";
import { t } from "../../../../messages/index.ts";
import type { ContactFindingRules } from "../queries.ts";

export interface AddressRulesProps {
  rules: ContactFindingRules;
  busy: boolean;
  onChange: (next: ContactFindingRules, saved: string) => void;
}

export function AddressRules({ rules, busy, onChange }: AddressRulesProps) {
  return (
    <section className="ce-app-settings" aria-label={t("contactFinding.rules")}>
      <h2 className="ui-title">{t("contactFinding.rules")}</h2>
      <p className="ui-body">{t("contactFinding.rulesText")}</p>
      <ul className="ce-app-settings__list">
        <li className="ce-app-settings__row">
          <span className="ce-app-settings__text">
            <span className="ce-app-settings__title">{t("contactFinding.risky")}</span>
            <span className="ui-small">{t("contactFinding.riskyText")}</span>
          </span>
          <Switch
            label={t("contactFinding.riskyLabel")}
            checked={rules.acceptRisky}
            disabled={busy}
            onCheckedChange={(acceptRisky) => {
              onChange(
                { ...rules, acceptRisky },
                t(acceptRisky ? "contactFinding.riskyOn" : "contactFinding.riskyOff"),
              );
            }}
          />
        </li>
        <li className="ce-app-settings__row">
          <span className="ce-app-settings__text">
            <span className="ce-app-settings__title">{t("contactFinding.freeMail")}</span>
            <span className="ui-small">{t("contactFinding.freeMailText")}</span>
          </span>
          <Switch
            label={t("contactFinding.freeMailLabel")}
            checked={rules.allowFreeMail}
            disabled={busy}
            onCheckedChange={(allowFreeMail) => {
              onChange(
                { ...rules, allowFreeMail },
                t(allowFreeMail ? "contactFinding.freeMailOn" : "contactFinding.freeMailOff"),
              );
            }}
          />
        </li>
      </ul>
    </section>
  );
}
