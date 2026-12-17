/**
 * The app's address (D-024): the API answers browsers only on the app's own
 * addresses. By default that is any https address on the API's domain; an
 * admin (or the holder of the setup code) can narrow it to exact addresses,
 * and the APP_ORIGINS variable overrides both.
 */
import { useSaveSetupAppOrigins } from "@ce/client";
import { Button, Field, Input, Notice } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { suw } from "./messages.ts";
import { accessBody, type SetupAccess, type SetupStatus } from "./access.ts";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";

export interface OriginsStepProps {
  access: SetupAccess;
  origins: NonNullable<SetupStatus["appOrigins"]>;
  onSaved: (status: SetupStatus) => void;
}

function explanation(origins: OriginsStepProps["origins"]): string {
  if (origins.source === "derived")
    return suw("setup.origins.derived", { site: origins.site ?? "" });
  if (origins.source === "settings") return suw("setup.origins.settings");
  return suw("setup.origins.variable");
}

export function OriginsStep({ access, origins, onSaved }: OriginsStepProps) {
  const save = useSaveSetupAppOrigins();
  const own = window.location.origin;
  const [value, setValue] = useState(
    origins.source === "settings" ? origins.origins.join(", ") : own,
  );

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const list = value
      .split(",")
      .map((origin) => origin.trim())
      .filter((origin) => origin !== "");
    save.mutate(
      { body: { ...accessBody(access), origins: list } },
      {
        onSuccess: (answer) => {
          onSaved(answer.setup);
        },
      },
    );
  };

  return (
    <form className="ce-app-form" onSubmit={onSubmit} aria-labelledby="setup-origins-title">
      <h2 id="setup-origins-title" className="ui-title">
        {suw("setup.origins.title")}
      </h2>
      <p className="ui-body">{explanation(origins)}</p>
      <Field label={suw("setup.origins.label")} hint={suw("setup.origins.hint", { origin: own })}>
        <Input
          name="origins"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
          }}
        />
      </Field>
      {save.data === undefined ? null : (
        <Notice tone="neutral" title={suw("setup.origins.savedTitle")} role="status">
          {suw("setup.origins.savedText")}
        </Notice>
      )}
      <ApiProblem area="setup" error={save.error} />
      <div className="ce-app-form__actions">
        <Button busy={save.isPending} type="submit" variant="secondary" disabled={save.isPending}>
          {save.isPending ? suw("setup.origins.busy") : suw("setup.origins.action")}
        </Button>
      </div>
    </form>
  );
}
