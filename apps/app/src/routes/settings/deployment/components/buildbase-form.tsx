/**
 * BuildBase's details after setup (T-087), the fields of first-run setup's
 * form. The two secrets are replace-only: left empty, the saved one is kept
 * and never shown back (only masked). The API tests the result with
 * BuildBase before anything is saved; a refused field is marked by name.
 */
import { Button, Field, Input, toast } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t, type MessageKey } from "../../../../messages/index.ts";
import { refusedFields } from "../../../setup/components/access.ts";
import { dt } from "./messages.ts";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import type { Deployment, DeploymentChanges } from "../queries.ts";

type FieldName = "serverUrl" | "orgId" | "clientId" | "clientSecret" | "apiToken";
type Saved = NonNullable<Deployment["buildbase"]>;

const FIELDS: readonly { name: FieldName; secret: boolean }[] = [
  { name: "serverUrl", secret: false },
  { name: "orgId", secret: false },
  { name: "clientId", secret: false },
  { name: "clientSecret", secret: true },
  { name: "apiToken", secret: true },
];

const label = (name: FieldName): MessageKey => `setup.buildbase.${name}.label`;
const hint = (name: FieldName): MessageKey => `setup.buildbase.${name}.hint`;

function hintOf(name: FieldName, saved: Saved): string {
  if (name !== "clientSecret" && name !== "apiToken") return t(hint(name));
  const masked = saved[name];
  return masked === null ? t(hint(name)) : dt("buildbase.keep", { masked });
}

export interface BuildBaseFormProps {
  saved: Saved;
  save: DeploymentChanges["saveBuildBase"];
}

export function BuildBaseForm({ saved, save }: BuildBaseFormProps) {
  const [values, setValues] = useState<Record<FieldName, string>>({
    serverUrl: saved.serverUrl,
    orgId: saved.orgId,
    clientId: saved.clientId,
    clientSecret: "",
    apiToken: "",
  });
  const refused = refusedFields(save.error);
  const complete = FIELDS.every(
    ({ name, secret }) => values[name].trim() !== "" || (secret && saved[name] !== null),
  );

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const secret = (name: "clientSecret" | "apiToken") => {
      const value = values[name].trim();
      return value === "" ? {} : { [name]: value };
    };
    save.mutate(
      {
        body: {
          serverUrl: values.serverUrl.trim(),
          orgId: values.orgId.trim(),
          clientId: values.clientId.trim(),
          ...secret("clientSecret"),
          ...secret("apiToken"),
        },
      },
      {
        onSuccess: () => {
          setValues((current) => ({ ...current, clientSecret: "", apiToken: "" }));
          toast(dt("buildbase.saved"));
        },
      },
    );
  };

  return (
    <form
      className="ce-app-form ce-settings__fields"
      onSubmit={onSubmit}
      aria-label={dt("buildbase.title")}
    >
      {FIELDS.map(({ name, secret }) => (
        <Field
          key={name}
          label={t(label(name))}
          hint={hintOf(name, saved)}
          error={refused.has(name) ? t("setup.buildbase.refused") : undefined}
        >
          <Input
            name={name}
            type={secret ? "password" : "text"}
            autoComplete="off"
            spellCheck={false}
            value={values[name]}
            onChange={(event) => {
              const value = event.target.value;
              setValues((current) => ({ ...current, [name]: value }));
            }}
          />
        </Field>
      ))}
      <ApiProblem area="deployment" title={dt("notSaved")} error={save.error} />
      <div className="ce-app-form__actions">
        <Button type="submit" disabled={save.isPending || !complete}>
          {save.isPending ? t("setup.buildbase.busy") : t("setup.buildbase.action")}
        </Button>
      </div>
    </form>
  );
}
