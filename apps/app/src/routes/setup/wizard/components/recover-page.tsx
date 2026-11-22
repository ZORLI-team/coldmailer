/**
 * `/setup?recover=1`, break-glass (CR-117): once the first admin exists the
 * setup code is retired, and if BuildBase's client secret then goes stale
 * nobody can sign in to change it. Whoever set the SETUP_TOKEN secret on the
 * API Worker (Cloudflare access) enters it here with BuildBase's current
 * details; the API checks them with BuildBase and replaces them, and nothing
 * else (audited as `setup_token`). Then people sign in again.
 */
import { Field, Input, TextLink } from "@ce/ui";
import { useState } from "react";
import { SIGN_IN_PATH } from "../../../../config/public-paths.ts";
import { BuildBaseForm, redirectUrl } from "./buildbase-step.tsx";
import { CopyValue } from "./copy-value.tsx";
import { Check, StepBody, WizardHeader } from "./frame.tsx";
import { wt } from "./messages.ts";

export function RecoverPage() {
  const [token, setToken] = useState("");
  const [saved, setSaved] = useState(false);
  return (
    <div className="ce-wizard">
      <WizardHeader where={wt("header.label")} />
      <div className="ce-wizard__page">
        <StepBody title={wt("recover.title")} text={wt("recover.text")}>
          {saved ? (
            <div className="ce-wizard__section">
              <Check>{wt("recover.saved")}</Check>
              <TextLink standalone size="body" href={SIGN_IN_PATH}>
                {wt("recover.signIn")}
              </TextLink>
            </div>
          ) : (
            <>
              <div className="ce-wizard__panel">
                <Field label={wt("recover.token.label")} hint={wt("recover.token.hint")}>
                  <Input
                    name="setupToken"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={token}
                    onChange={(event) => {
                      setToken(event.target.value);
                    }}
                  />
                </Field>
                <span className="ui-body">{wt("buildbase.two")}</span>
                <CopyValue value={redirectUrl()} name={wt("buildbase.redirect")} />
              </div>
              {token.trim() === "" ? null : (
                <BuildBaseForm
                  access={{ via: "token", token: token.trim() }}
                  saved={null}
                  recover
                  onSaved={() => {
                    setSaved(true);
                  }}
                  onRedirectRefused={() => undefined}
                />
              )}
            </>
          )}
        </StepBody>
      </div>
    </div>
  );
}
