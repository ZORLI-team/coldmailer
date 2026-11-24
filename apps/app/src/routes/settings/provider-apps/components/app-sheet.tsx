/**
 * Adding or editing a provider app (AC-F017-1, AC-F017-2), in a side sheet:
 * the redirect URI to register, the provider, who may use it (instance
 * admins may add an app for every workspace), its name, client id and
 * secret (kept in the vault, shown masked), and the provider's own fields.
 */
import { Button, Field, Input, Sheet, SheetClose, SheetContent, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../../messages/index.ts";
import { paw } from "./messages.ts";
import { useAddApp, useUpdateApp, type ProviderApp } from "../queries.ts";
import { Choice } from "./choice.tsx";
import {
  changesOf,
  DEFAULT_AUDIENCE,
  emptyForm,
  formOf,
  isComplete,
  newAppOf,
  type AppForm,
} from "./form-state.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { ProviderFields, TextField } from "./provider-fields.tsx";

const FORM_ID = "provider-app-form";

export interface AppSheetProps {
  /** The app to edit; null to add one. */
  app: ProviderApp | null;
  redirectUri: string;
  instanceAdmin: boolean;
  onClose: () => void;
}

export function AppSheet({ app, redirectUri, instanceAdmin, onClose }: AppSheetProps) {
  const adding = app === null;
  const [form, setForm] = useState<AppForm>(() => (app === null ? emptyForm() : formOf(app)));
  const add = useAddApp();
  const update = useUpdateApp();
  const change = (changes: Partial<AppForm>) => {
    setForm((current) => ({ ...current, ...changes }));
  };
  const mutations = [add.workspace, add.instance, update.workspace, update.instance];
  const busy = mutations.some((each) => each.isPending);
  const error = mutations.find((each) => each.error !== null)?.error ?? null;

  const done = (name: string) => {
    toast(adding ? paw("providerApps.added", { name }) : paw("providerApps.saved", { name }));
    onClose();
  };

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    if (!isComplete(form, adding)) return;
    const options = {
      onSuccess: () => {
        done(form.name.trim());
      },
    };
    if (app === null) {
      const body = newAppOf(form);
      if (form.level === "instance") add.instance.mutate({ body }, options);
      else add.workspace.mutate({ body }, options);
      return;
    }
    const input = { path: { id: app.id }, body: changesOf(form) };
    if (app.scope === "instance") update.instance.mutate(input, options);
    else update.workspace.mutate(input, options);
  };

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        title={
          adding
            ? paw("providerApps.form.addTitle")
            : paw("providerApps.form.editTitle", { name: app.name })
        }
        description={paw("providerApps.form.description")}
        closeLabel={t("app.close")}
        footer={
          <>
            <SheetClose asChild>
              <Button>{t("app.cancel")}</Button>
            </SheetClose>
            <Button
              type="submit"
              form={FORM_ID}
              variant="primary"
              disabled={busy || !isComplete(form, adding)}
            >
              {busy
                ? paw("providerApps.form.saving")
                : adding
                  ? paw("providerApps.form.add")
                  : paw("providerApps.form.save")}
            </Button>
          </>
        }
      >
        <form id={FORM_ID} className="ce-app-form" onSubmit={onSubmit}>
          <Field
            label={paw("providerApps.form.redirect")}
            hint={paw("providerApps.form.redirectHint")}
          >
            <Input readOnly value={app?.redirectUri ?? redirectUri} />
          </Field>
          {app?.pushEndpoint === undefined || app.pushEndpoint === null ? null : (
            <Field label={paw("providerApps.form.push")} hint={paw("providerApps.form.pushHint")}>
              <Input readOnly value={app.pushEndpoint} />
            </Field>
          )}
          <Choice
            label={paw("providerApps.form.provider")}
            value={form.provider}
            disabled={!adding}
            options={[
              { value: "google", label: paw("providerApps.provider.google") },
              { value: "microsoft", label: paw("providerApps.provider.microsoft") },
            ]}
            onChange={(provider) => {
              change({ provider, audience: DEFAULT_AUDIENCE[provider] });
            }}
          />
          {adding && instanceAdmin ? (
            <Choice
              label={paw("providerApps.form.level")}
              value={form.level}
              options={[
                { value: "workspace", label: paw("providerApps.form.level.workspace") },
                { value: "instance", label: paw("providerApps.form.level.instance") },
              ]}
              onChange={(level) => {
                change({ level });
              }}
            />
          ) : null}
          <TextField
            label={paw("providerApps.form.name")}
            hint={paw("providerApps.form.nameHint")}
            value={form.name}
            onChange={(name) => {
              change({ name });
            }}
          />
          <TextField
            label={paw("providerApps.form.clientId")}
            value={form.clientId}
            onChange={(clientId) => {
              change({ clientId });
            }}
          />
          <TextField
            type="password"
            label={paw("providerApps.form.clientSecret")}
            hint={
              adding
                ? paw("providerApps.form.clientSecretHint")
                : paw("providerApps.form.clientSecretKeep", { masked: app.secretMasked })
            }
            value={form.clientSecret}
            onChange={(clientSecret) => {
              change({ clientSecret });
            }}
          />
          <ProviderFields form={form} change={change} />
          <ApiProblem area="providerApps" error={error} />
        </form>
      </SheetContent>
    </Sheet>
  );
}
