/**
 * Step 1: the setup code the API wrote to its Worker logs (D-024), or the
 * SETUP_TOKEN secret when the instance uses that override. The API checks it
 * and answers where setup stands (AC-F009-2, AC-F009-3). A person already
 * signed in without the code enters it here to become the first admin.
 */
import { useVerifySetup, type Schemas } from "@ce/client";
import { Button, Field, Input } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { t } from "../../../messages/index.ts";
import type { SetupStatus } from "./access.ts";
import { SetupProblem } from "./setup-problem.tsx";

export interface TokenStepProps {
  /** What opens setup: the logged code (the default) or the SETUP_TOKEN override. */
  kind?: Schemas.PublicSetupStatus["access"];
  /** The person is signed in but not admin yet: the code makes them the first admin. */
  claim?: boolean;
  onAccepted: (token: string, status: SetupStatus, via: "token" | "admin") => void;
}

export function TokenStep({ kind = "setup_code", claim = false, onAccepted }: TokenStepProps) {
  const verify = useVerifySetup();
  const [token, setToken] = useState("");
  const usesToken = kind === "setup_token";

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    const value = token.trim();
    if (value === "") return;
    verify.mutate(
      { body: { token: value } },
      {
        onSuccess: (answer) => {
          onAccepted(value, answer.setup, answer.via);
        },
      },
    );
  };

  return (
    <form className="ce-app-form" onSubmit={onSubmit} aria-labelledby="setup-token-title">
      <h2 id="setup-token-title" className="ui-title">
        {t(claim ? "setup.token.claimTitle" : "setup.token.title")}
      </h2>
      <p className="ui-body">
        {t(
          claim
            ? "setup.token.claimText"
            : usesToken
              ? "setup.token.tokenText"
              : "setup.token.text",
        )}
      </p>
      {usesToken ? null : <p className="ui-body">{t("setup.token.where")}</p>}
      <Field
        label={t(usesToken ? "setup.token.tokenLabel" : "setup.token.label")}
        hint={t(usesToken ? "setup.token.tokenHint" : "setup.token.hint")}
      >
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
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
