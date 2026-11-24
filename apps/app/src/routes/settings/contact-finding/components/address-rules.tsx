/**
 * Which found addresses may be enrolled (AC-F039-3): only valid ones unless
 * the workspace accepts risky ones too, and none at free mail services
 * unless it allows them. Each switch saves the `contact_finding` section at
 * once.
 */
import { Switch } from "@ce/ui";
import { cfw } from "./messages.ts";
import type { ContactFindingRules } from "../queries.ts";

export interface AddressRulesProps {
  rules: ContactFindingRules;
  busy: boolean;
  onChange: (next: ContactFindingRules, saved: string) => void;
}

export function AddressRules({ rules, busy, onChange }: AddressRulesProps) {
  return (
    <section className="ce-app-settings" aria-label={cfw("contactFinding.rules")}>
      <h2 className="ui-title">{cfw("contactFinding.rules")}</h2>
      <p className="ui-body">{cfw("contactFinding.rulesText")}</p>
      <ul className="ce-app-settings__list">
        <li className="ce-app-settings__row">
          <span className="ce-app-settings__text">
            <span className="ce-app-settings__title">{cfw("contactFinding.risky")}</span>
            <span className="ui-small">{cfw("contactFinding.riskyText")}</span>
          </span>
          <Switch
            label={cfw("contactFinding.riskyLabel")}
            checked={rules.acceptRisky}
            disabled={busy}
            onCheckedChange={(acceptRisky) => {
              onChange(
                { ...rules, acceptRisky },
                cfw(acceptRisky ? "contactFinding.riskyOn" : "contactFinding.riskyOff"),
              );
            }}
          />
        </li>
        <li className="ce-app-settings__row">
          <span className="ce-app-settings__text">
            <span className="ce-app-settings__title">{cfw("contactFinding.freeMail")}</span>
            <span className="ui-small">{cfw("contactFinding.freeMailText")}</span>
          </span>
          <Switch
            label={cfw("contactFinding.freeMailLabel")}
            checked={rules.allowFreeMail}
            disabled={busy}
            onCheckedChange={(allowFreeMail) => {
              onChange(
                { ...rules, allowFreeMail },
                cfw(allowFreeMail ? "contactFinding.freeMailOn" : "contactFinding.freeMailOff"),
              );
            }}
          />
        </li>
      </ul>
    </section>
  );
}
