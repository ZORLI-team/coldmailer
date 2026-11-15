/**
 * Step 1: the setup token, the SETUP_TOKEN secret on the API Worker. The API
 * checks it and answers where setup stands (AC-F009-2, AC-F009-3).
 */
import { useVerifySetup } from "@ce/client";
import { Button, Field, Input } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../messages/index.ts";
import type { SetupStatus } from "./access.ts";
import { SetupProblem } from "./setup-problem.tsx";

export interface TokenStepProps {
  onAccepted: (token: string, status: SetupStatus) => void;
}

export function TokenStep({ onAccepted }: TokenStepProps) {
  const verify = useVerifySetup();
  const [token, setToken] = useState("");

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const value = token.trim();
    if (value === "") return;
    verify.mutate(
      { body: { token: value } },
      {
        onSuccess: (answer) => {
          onAccepted(value, answer.setup);
        },
      },
    );
  };

  return (
    <form className="ce-app-form" onSubmit={onSubmit} aria-labelledby="setup-token-title">
      <h2 id="setup-token-title" className="ui-title">
        {t("setup.token.title")}
      </h2>
      <p className="ui-body">{t("setup.token.text")}</p>
      <Field label={t("setup.token.label")} hint={t("setup.token.hint")}>
        <Input
          type="password"
          autoComplete="off"
          value={token}
          onChange={(event) => {
            setToken(event.target.value);
          }}
        />
      </Field>
      <SetupProblem error={verify.error} />
      <div className="ce-app-form__actions">
        <Button type="submit" variant="primary" disabled={verify.isPending || token.trim() === ""}>
          {verify.isPending ? t("setup.token.busy") : t("setup.token.action")}
        </Button>
      </div>
    </form>
  );
}
