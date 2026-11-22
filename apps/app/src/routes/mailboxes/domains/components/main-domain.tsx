/**
 * The workspace's main domain (AC-F022-3), kept in the `sending_domains`
 * settings section: once named, it is never used for cold campaigns, so
 * everyday email stays safe. Replies from it still go.
 */
import { Button, Field, Input, Notice, Skeleton, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import { MAIN_DOMAIN_SECTION, useMainDomainSetting, type DomainChanges } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";

export function MainDomain({ save }: { save: DomainChanges["saveMainDomain"] }) {
  const setting = useMainDomainSetting();
  const [draft, setDraft] = useState<string | null>(null);
  if (setting.isPending)
    return <Skeleton className="ce-app-skeleton--row" aria-label={t("app.loading")} />;
  if (setting.isError) return <ApiProblem area="sendingDomains" error={setting.error} />;
  const stored = setting.data.setting.value["mainDomain"];
  const current = typeof stored === "string" ? stored : null;
  const value = draft ?? current ?? "";
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const mainDomain = value.trim() === "" ? null : value.trim();
    save.mutate(
      {
        path: { section: MAIN_DOMAIN_SECTION },
        body: { value: { mainDomain }, version: setting.data.setting.version },
      },
      {
        onSuccess: () => {
          setDraft(null);
          toast(t("sendingDomains.main.saved"));
        },
      },
    );
  };
  return (
    <section
      id="main-domain"
      className="ce-app-settings"
      aria-label={t("sendingDomains.main.heading")}
    >
      <h2 className="ui-title">{t("sendingDomains.main.heading")}</h2>
      <Notice role="status">
        {current === null
          ? t("sendingDomains.main.unset")
          : t("sendingDomains.main.blocked", { domain: current })}
      </Notice>
      <form
        className="ce-app-form"
        aria-label={t("sendingDomains.main.heading")}
        onSubmit={onSubmit}
      >
        <Field label={t("sendingDomains.main.label")} hint={t("sendingDomains.main.hint")}>
          <Input
            value={value}
            spellCheck={false}
            autoCapitalize="none"
            onChange={(event) => {
              setDraft(event.target.value);
            }}
          />
        </Field>
        <div className="ce-app-form__actions">
          <Button type="submit" disabled={save.isPending || draft === null}>
            {t("sendingDomains.main.save")}
          </Button>
        </div>
      </form>
      <ApiProblem area="sendingDomains" error={save.error} />
    </section>
  );
}
