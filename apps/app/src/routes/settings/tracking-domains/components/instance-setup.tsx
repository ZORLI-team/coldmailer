/**
 * Cloudflare for SaaS for this instance (instance admins only): the zone
 * whose custom hostnames carry every workspace's tracking domains, an API
 * token that may edit them (tested before it is saved, kept in the vault,
 * shown only masked), and the CNAME target, the zone's fallback origin
 * unless named here.
 */
import { Button, Field, Input, Skeleton, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import { useTrackingSetup, type TrackingChanges } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";

interface Draft {
  readonly zoneId: string;
  readonly token: string;
  readonly cnameTarget: string;
}

const EMPTY: Draft = { zoneId: "", token: "", cnameTarget: "" };

export function InstanceSetup({ changes }: { changes: TrackingChanges }) {
  const setup = useTrackingSetup(true);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const { saveSetup, forgetSetup } = changes;
  let body;
  if (setup.isPending)
    body = <Skeleton className="ce-app-skeleton--row" aria-label={t("app.loading")} />;
  else if (setup.isError) body = <ApiProblem area="trackingDomains" error={setup.error} />;
  else if (setup.data.configured)
    body = (
      <div className="ce-app-settings__row">
        <span className="ce-app-settings__text">
          <span className="ui-small">
            {t("trackingDomains.setup.connected", {
              zone: setup.data.zoneName ?? "",
              target: setup.data.cnameTarget ?? "",
            })}
          </span>
          <span className="ui-small">
            {t("trackingDomains.setup.token", { masked: setup.data.masked ?? "" })}
          </span>
        </span>
        <Button
          disabled={forgetSetup.isPending}
          onClick={() => {
            forgetSetup.mutate(
              {},
              { onSuccess: () => toast(t("trackingDomains.setup.forgotten")) },
            );
          }}
        >
          {t("trackingDomains.setup.forget")}
        </Button>
      </div>
    );
  else {
    const set = (field: keyof Draft) => (event: { target: { value: string } }) => {
      setDraft({ ...draft, [field]: event.target.value });
    };
    const onSubmit = (event: SyntheticEvent) => {
      event.preventDefault();
      const target = draft.cnameTarget.trim();
      saveSetup.mutate(
        {
          body: {
            zoneId: draft.zoneId.trim(),
            token: draft.token.trim(),
            ...(target === "" ? {} : { cnameTarget: target }),
          },
        },
        {
          onSuccess: () => {
            setDraft(EMPTY);
            toast(t("trackingDomains.setup.saved"));
          },
        },
      );
    };
    body = (
      <form
        className="ce-app-form"
        aria-label={t("trackingDomains.setup.heading")}
        onSubmit={onSubmit}
      >
        <Field label={t("trackingDomains.setup.zone")} hint={t("trackingDomains.setup.zoneHint")}>
          <Input value={draft.zoneId} spellCheck={false} onChange={set("zoneId")} />
        </Field>
        <Field
          label={t("trackingDomains.setup.tokenLabel")}
          hint={t("trackingDomains.setup.tokenHint")}
        >
          <Input type="password" autoComplete="off" value={draft.token} onChange={set("token")} />
        </Field>
        <Field
          label={t("trackingDomains.setup.target")}
          hint={t("trackingDomains.setup.targetHint")}
        >
          <Input value={draft.cnameTarget} spellCheck={false} onChange={set("cnameTarget")} />
        </Field>
        <div className="ce-app-form__actions">
          <Button
            type="submit"
            disabled={
              saveSetup.isPending || draft.zoneId.trim() === "" || draft.token.trim() === ""
            }
          >
            {saveSetup.isPending
              ? t("trackingDomains.setup.testing")
              : t("trackingDomains.setup.save")}
          </Button>
        </div>
      </form>
    );
  }
  return (
    <section className="ce-app-settings" aria-label={t("trackingDomains.setup.heading")}>
      <h2 className="ui-title">{t("trackingDomains.setup.heading")}</h2>
      <p className="ui-body">{t("trackingDomains.setup.text")}</p>
      {body}
      <ApiProblem area="trackingDomains" error={saveSetup.error ?? forgetSetup.error} />
    </section>
  );
}
