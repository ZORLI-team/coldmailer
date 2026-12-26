/**
 * Cloudflare for SaaS for this instance (instance admins only): the zone
 * whose custom hostnames carry every workspace's tracking domains, an API
 * token that may edit them (tested before it is saved, kept in the vault,
 * shown only masked), and the CNAME target, the zone's fallback origin
 * unless named here.
 */
import { Button, Field, Input, Loading, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import { ConfirmDialog } from "../../../../components/confirm-dialog.tsx";
import { tdw } from "./messages.ts";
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
  const [replacing, setReplacing] = useState(false);
  const [forgetting, setForgetting] = useState(false);
  const { saveSetup, forgetSetup } = changes;
  let body;
  if (setup.isPending) body = <Loading shape="row" label={t("app.loading")} />;
  else if (setup.isLoadingError) body = <ApiProblem area="trackingDomains" error={setup.error} />;
  else if (setup.data.configured && !replacing)
    body = (
      <div className="ce-app-settings__row">
        <span className="ce-app-settings__text">
          <span className="ui-small">
            {tdw("trackingDomains.setup.connected", {
              zone: setup.data.zoneName ?? "",
              target: setup.data.cnameTarget ?? "",
            })}
          </span>
          <span className="ui-small">
            {tdw("trackingDomains.setup.token", { masked: setup.data.masked ?? "" })}
          </span>
        </span>
        <Button
          onClick={() => {
            saveSetup.reset();
            // Its zone id is not shown again, only the zone's name; the target stays unless changed.
            setDraft({ ...EMPTY, cnameTarget: setup.data.cnameTarget ?? "" });
            setReplacing(true);
          }}
        >
          {tdw("trackingDomains.setup.replace")}
        </Button>
        <Button
          variant="quiet"
          onClick={() => {
            forgetSetup.reset();
            setForgetting(true);
          }}
        >
          {tdw("trackingDomains.setup.forget")}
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
            setReplacing(false);
            toast(tdw("trackingDomains.setup.saved"));
          },
        },
      );
    };
    body = (
      <form
        className="ce-app-form"
        aria-label={tdw("trackingDomains.setup.heading")}
        onSubmit={onSubmit}
      >
        <Field
          label={tdw("trackingDomains.setup.zone")}
          hint={tdw("trackingDomains.setup.zoneHint")}
        >
          <Input value={draft.zoneId} spellCheck={false} onChange={set("zoneId")} />
        </Field>
        <Field
          label={tdw("trackingDomains.setup.tokenLabel")}
          hint={tdw("trackingDomains.setup.tokenHint")}
        >
          <Input type="password" autoComplete="off" value={draft.token} onChange={set("token")} />
        </Field>
        <Field
          label={tdw("trackingDomains.setup.target")}
          hint={tdw("trackingDomains.setup.targetHint")}
        >
          <Input value={draft.cnameTarget} spellCheck={false} onChange={set("cnameTarget")} />
        </Field>
        <div className="ce-app-form__actions">
          <Button
            busy={saveSetup.isPending}
            type="submit"
            disabled={
              saveSetup.isPending || draft.zoneId.trim() === "" || draft.token.trim() === ""
            }
          >
            {saveSetup.isPending
              ? tdw("trackingDomains.setup.testing")
              : tdw("trackingDomains.setup.save")}
          </Button>
          {replacing ? (
            <Button
              onClick={() => {
                setReplacing(false);
              }}
            >
              {t("app.cancel")}
            </Button>
          ) : null}
        </div>
      </form>
    );
  }
  return (
    <section className="ce-app-settings" aria-label={tdw("trackingDomains.setup.heading")}>
      <h2 className="ui-title">{tdw("trackingDomains.setup.heading")}</h2>
      <p className="ui-body">{tdw("trackingDomains.setup.text")}</p>
      {body}
      <ApiProblem area="trackingDomains" error={saveSetup.error} />
      <ConfirmDialog
        open={forgetting}
        onOpenChange={setForgetting}
        title={tdw("trackingDomains.setup.forgetTitle")}
        text={tdw("trackingDomains.setup.forgetText")}
        confirmLabel={tdw("trackingDomains.setup.forget")}
        caution
        busy={forgetSetup.isPending}
        problem={<ApiProblem area="trackingDomains" error={forgetSetup.error} />}
        onConfirm={() => {
          forgetSetup.mutate(
            {},
            {
              onSuccess: () => {
                setForgetting(false);
                toast(tdw("trackingDomains.setup.forgotten"));
              },
            },
          );
        }}
      />
    </section>
  );
}
