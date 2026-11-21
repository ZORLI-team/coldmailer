/**
 * Step 2: BuildBase's details from its console. The API tests them with a
 * token exchange before it saves the two secrets in the vault (AC-F009-2);
 * a refused field is marked here, by name, never echoing a value.
 */
import { useSaveSetupBuildBase } from "@ce/client";
import { Button, Field, Input } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { SIGN_IN_PATH } from "../../../config/public-paths.ts";
import { t, type MessageKey } from "../../../messages/index.ts";
import {
  accessBody,
  BUILDBASE_DEFAULT_SERVER_URL,
  refusedFields,
  type SetupAccess,
  type SetupStatus,
} from "./access.ts";
import { SetupProblem } from "./setup-problem.tsx";

type FieldName = "serverUrl" | "orgId" | "clientId" | "clientSecret" | "apiToken";

const FIELDS: readonly { name: FieldName; secret: boolean }[] = [
  { name: "serverUrl", secret: false },
  { name: "orgId", secret: false },
  { name: "clientId", secret: false },
  { name: "clientSecret", secret: true },
  { name: "apiToken", secret: true },
];

const label = (name: FieldName): MessageKey => `setup.buildbase.${name}.label`;
const hint = (name: FieldName): MessageKey => `setup.buildbase.${name}.hint`;

export interface BuildBaseStepProps {
  access: SetupAccess;
  saved: SetupStatus["buildbase"];
  onSaved: (status: SetupStatus) => void;
  /** False when another action on the page is the primary one (design: one accent). */
  primary?: boolean;
}

export function BuildBaseStep({ access, saved, onSaved, primary = true }: BuildBaseStepProps) {
  const save = useSaveSetupBuildBase();
  const [values, setValues] = useState<Record<FieldName, string>>({
    serverUrl: saved?.serverUrl ?? BUILDBASE_DEFAULT_SERVER_URL,
    orgId: saved?.orgId ?? "",
    clientId: saved?.clientId ?? "",
    clientSecret: "",
    apiToken: "",
  });
  const refused = refusedFields(save.error);
  const complete = FIELDS.every(({ name }) => values[name].trim() !== "");

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const buildbase = {
      serverUrl: values.serverUrl.trim(),
      orgId: values.orgId.trim(),
      clientId: values.clientId.trim(),
      clientSecret: values.clientSecret.trim(),
      apiToken: values.apiToken.trim(),
    };
    save.mutate(
      { body: { ...accessBody(access), buildbase } },
      {
        onSuccess: (answer) => {
          setValues((current) => ({ ...current, clientSecret: "", apiToken: "" }));
          onSaved(answer.setup);
        },
      },
    );
  };

  return (
    <form className="ce-app-form" onSubmit={onSubmit} aria-labelledby="setup-buildbase-title">
      <h2 id="setup-buildbase-title" className="ui-title">
        {t("setup.buildbase.title")}
      </h2>
      <p className="ui-body">
        {t("setup.buildbase.text", { redirect: `${window.location.origin}${SIGN_IN_PATH}` })}
      </p>
      {FIELDS.map(({ name, secret }) => (
        <Field
          key={name}
          label={t(label(name))}
          hint={t(hint(name))}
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
      <SetupProblem error={save.error} />
      <div className="ce-app-form__actions">
        <Button
          type="submit"
          variant={primary ? "primary" : "secondary"}
          disabled={save.isPending || !complete}
        >
          {save.isPending ? t("setup.buildbase.busy") : t("setup.buildbase.action")}
        </Button>
      </div>
    </form>
  );
}
