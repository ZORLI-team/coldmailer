/**
 * The instance's AI Gateway (instance admins only): the Cloudflare account
 * id and gateway id that carry every call to an outside model provider and
 * log Workers AI. Kept in the instance settings section `model_gateway`
 * (D-024: entered here, never an environment variable).
 */
import { Button, Field, Input, Skeleton, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import { mow } from "./messages.ts";
import { GATEWAY_SECTION, useGatewaySetting, type ModelChanges } from "../queries.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";

interface Draft {
  readonly accountId: string;
  readonly gatewayId: string;
}

const text = (value: unknown) => (typeof value === "string" ? value : "");

export function GatewaySettings({ save }: { save: ModelChanges["saveGateway"] }) {
  const setting = useGatewaySetting(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  if (setting.isPending)
    return <Skeleton className="ce-app-skeleton--row" aria-label={t("app.loading")} />;
  if (setting.isError) return <ApiProblem area="models" error={setting.error} />;
  const { value, version } = setting.data.setting;
  const current = draft ?? {
    accountId: text(value["accountId"]),
    gatewayId: text(value["gatewayId"]),
  };
  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const accountId = current.accountId.trim();
    const gatewayId = current.gatewayId.trim();
    save.mutate(
      {
        path: { section: GATEWAY_SECTION },
        body: {
          value: {
            accountId: accountId === "" ? null : accountId,
            gatewayId: gatewayId === "" ? null : gatewayId,
          },
          version,
        },
      },
      {
        onSuccess: () => {
          setDraft(null);
          toast(mow("models.gateway.saved"));
        },
      },
    );
  };
  return (
    <section className="ce-app-settings" aria-label={mow("models.gateway.heading")}>
      <h2 className="ui-title">{mow("models.gateway.heading")}</h2>
      <p className="ui-body">{mow("models.gateway.text")}</p>
      <form className="ce-app-form" aria-label={mow("models.gateway.heading")} onSubmit={onSubmit}>
        <Field label={mow("models.gateway.account")} hint={mow("models.gateway.accountHint")}>
          <Input
            value={current.accountId}
            spellCheck={false}
            autoCapitalize="none"
            onChange={(event) => {
              setDraft({ ...current, accountId: event.target.value });
            }}
          />
        </Field>
        <Field label={mow("models.gateway.gateway")} hint={mow("models.gateway.gatewayHint")}>
          <Input
            value={current.gatewayId}
            spellCheck={false}
            autoCapitalize="none"
            onChange={(event) => {
              setDraft({ ...current, gatewayId: event.target.value });
            }}
          />
        </Field>
        <div className="ce-app-form__actions">
          <Button type="submit" disabled={save.isPending || draft === null}>
            {mow("models.gateway.save")}
          </Button>
        </div>
      </form>
      <ApiProblem area="models" error={save.error} />
    </section>
  );
}
