/**
 * The workspace's rules for members' own model choices (AC-F026-4) and its
 * monthly AI spend cap (AC-F026-3), kept in the `models` settings section:
 * whether members' choices count, the providers they may use, and the cap
 * in US dollars (empty: no cap). Saved together.
 */
import { Button, CheckboxField, Field, Input, Skeleton, Switch, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import { mow } from "./messages.ts";
import {
  MODELS_SECTION,
  useModelRules,
  type ModelChanges,
  type ModelProvider,
} from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { readRules, type Rules } from "./rules.ts";

interface MemberRulesProps {
  providers: readonly ModelProvider[];
  save: ModelChanges["saveRules"];
}

export function MemberRules({ providers, save }: MemberRulesProps) {
  const setting = useModelRules();
  const [draft, setDraft] = useState<Rules | null>(null);
  if (setting.isPending) return <Skeleton shape="row" aria-label={t("app.loading")} />;
  if (setting.isError) return <ApiProblem area="models" error={setting.error} />;
  const stored = readRules(setting.data.setting.value, providers);
  const rules = draft ?? stored;
  const change = (changes: Partial<Rules>) => {
    setDraft({ ...rules, ...changes });
  };
  const capText = rules.cap.trim();
  const cap = capText === "" ? null : Number(capText);
  const capValid = cap === null || (Number.isFinite(cap) && cap >= 0);

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!capValid) return;
    const everyone = providers.every((provider) => rules.allowed.includes(provider.id));
    save.mutate(
      {
        path: { section: MODELS_SECTION },
        body: {
          value: {
            allowedProviders: everyone ? null : rules.allowed,
            membersMayChoose: rules.membersMayChoose,
            monthlySpendCapUsd: cap,
          },
          version: setting.data.setting.version,
        },
      },
      {
        onSuccess: () => {
          setDraft(null);
          toast(mow("models.rules.saved"));
        },
      },
    );
  };

  return (
    <section className="ce-app-settings" aria-label={mow("models.rules.heading")}>
      <h2 className="ui-title">{mow("models.rules.heading")}</h2>
      <form className="ce-app-form" aria-label={mow("models.rules.heading")} onSubmit={onSubmit}>
        <Switch
          label={mow("models.rules.membersMayChoose")}
          checked={rules.membersMayChoose}
          onCheckedChange={(membersMayChoose) => {
            change({ membersMayChoose });
          }}
        />
        <fieldset className="ce-app-form">
          <legend className="ui-label">{mow("models.rules.allowed")}</legend>
          {providers.map((provider) => (
            <CheckboxField
              key={provider.id}
              label={provider.name}
              checked={rules.allowed.includes(provider.id)}
              onCheckedChange={(checked) => {
                const others = rules.allowed.filter((id) => id !== provider.id);
                change({ allowed: checked === true ? [...others, provider.id] : others });
              }}
            />
          ))}
        </fieldset>
        <Field
          label={mow("models.rules.cap")}
          hint={mow("models.rules.capHint")}
          {...(capValid ? {} : { error: mow("models.rules.capError") })}
        >
          <Input
            inputMode="decimal"
            value={rules.cap}
            onChange={(event) => {
              change({ cap: event.target.value });
            }}
          />
        </Field>
        <div className="ce-app-form__actions">
          <Button
            busy={save.isPending}
            type="submit"
            disabled={save.isPending || draft === null || !capValid}
          >
            {mow("models.rules.save")}
          </Button>
        </div>
      </form>
      <ApiProblem area="models" error={save.error} />
    </section>
  );
}
