/**
 * Step 3, connect BuildBase (T-091; boards AdminBuildBase and AdminPhone):
 * the console steps, the redirect URL to register (this app's own address,
 * with Copy), and Test and save: the API tests the details with BuildBase
 * before it saves the two secrets in the vault (AC-F009-2). A refused field
 * is marked by name, never echoing a value; secrets are never shown back.
 * When BuildBase refuses the redirect URL, the copy field is marked and says
 * what to do (CR-117).
 * Optionally, the app's addresses can be narrowed (AC-F007-4).
 */
import { isApiError, useSaveSetupBuildBase } from "@ce/client";
import { DEFAULT_BUILDBASE_SERVER_URL } from "@ce/core/deployment";
import { Button, Field, Input } from "@ce/ui";
import { useState, type SyntheticEvent } from "react";
import { redirectUrl } from "../../components/redirect-url.ts";
import {
  accessBody,
  refusedFields,
  type SetupAccess,
  type SetupStatus,
} from "../../components/access.ts";
import { OriginsStep } from "../../components/origins-step.tsx";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { CopyValue } from "../../../../components/copy-value.tsx";
import { Check, StepBody, StuckPanel } from "./frame.tsx";
import { wt, type WizardKey } from "./messages.ts";

type FieldName = "orgId" | "clientId" | "clientSecret" | "apiToken" | "serverUrl";

const FIELDS: readonly { name: FieldName; secret: boolean }[] = [
  { name: "orgId", secret: false },
  { name: "clientId", secret: false },
  { name: "clientSecret", secret: true },
  { name: "apiToken", secret: true },
  { name: "serverUrl", secret: false },
];

const label = (name: FieldName): WizardKey => `buildbase.${name}.label`;
const hint = (name: FieldName): WizardKey => `buildbase.${name}.hint`;

/** BuildBase's answer when the auth client does not list the redirect URL. */
const RETURN_URL_REFUSED = "setup.return_url_refused";

interface FormProps {
  access: SetupAccess;
  saved: SetupStatus["buildbase"];
  onSaved: (status: SetupStatus) => void;
  /** Whether the last Test and save failed on the redirect URL. */
  onRedirectRefused: (refused: boolean) => void;
  /** Break-glass with SETUP_TOKEN after the first admin (CR-117, `recover-page.tsx`). */
  recover?: boolean;
}

export function BuildBaseForm({
  access,
  saved,
  onSaved,
  onRedirectRefused,
  recover = false,
}: FormProps) {
  const save = useSaveSetupBuildBase();
  const [values, setValues] = useState<Record<FieldName, string>>({
    serverUrl: saved?.serverUrl ?? DEFAULT_BUILDBASE_SERVER_URL,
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
    onRedirectRefused(false);
    save.mutate(
      {
        body: { ...accessBody(access), ...(recover ? { recover: true as const } : {}), buildbase },
      },
      {
        onSuccess: (answer) => {
          setValues((current) => ({ ...current, clientSecret: "", apiToken: "" }));
          onSaved(answer.setup);
        },
        onError: (error) => {
          onRedirectRefused(isApiError(error, RETURN_URL_REFUSED));
        },
      },
    );
  };

  return (
    <form className="ce-wizard__panel" onSubmit={onSubmit} aria-label={wt("buildbase.form")}>
      {FIELDS.map(({ name, secret }) => (
        <Field
          key={name}
          label={wt(label(name))}
          hint={wt(hint(name))}
          error={refused.has(name) ? wt("buildbase.refused") : undefined}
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
      {/* A refused redirect URL is told beside its copy field, in the wizard's words (CR-117). */}
      <ApiProblem
        area="setup"
        error={isApiError(save.error, RETURN_URL_REFUSED) ? null : save.error}
      />
      <div className="ce-app-form__actions">
        <Button busy={save.isPending} type="submit" disabled={save.isPending || !complete}>
          {save.isPending ? wt("buildbase.busy") : wt("buildbase.action")}
        </Button>
        {save.data === undefined ? null : <Check>{wt("buildbase.saved")}</Check>}
      </div>
    </form>
  );
}

export interface BuildBaseStepProps {
  /** Null when the page holds neither the setup code nor an admin's sign-in. */
  access: SetupAccess | null;
  status: SetupStatus | null;
  /** BuildBase's details are saved. */
  saved: boolean;
  /** The app's configuration has caught up with the save, so people can sign in. */
  ready: boolean;
  onSaved: (status: SetupStatus) => void;
}

const REDIRECT_REFUSED_ID = "ce-wizard-redirect-refused";

/** The redirect URL to copy, and what to do when BuildBase refused it. */
export function RedirectUrl({ refused }: { refused: boolean }) {
  return (
    <>
      <CopyValue
        value={redirectUrl()}
        label={wt("buildbase.redirect")}
        {...(refused ? { attention: REDIRECT_REFUSED_ID } : {})}
      />
      {refused ? (
        <p id={REDIRECT_REFUSED_ID} className="ui-small ce-wizard__attention" role="alert">
          {wt("buildbase.redirectRefused")}
        </p>
      ) : null}
    </>
  );
}

function ConsoleSteps({ redirectRefused }: { redirectRefused: boolean }) {
  return (
    <div className="ce-wizard__panel">
      <strong className="ui-label">{wt("buildbase.console")}</strong>
      <ol className="ui-body">
        <li>{wt("buildbase.one")}</li>
        <li>
          <span>{wt("buildbase.two")}</span>
          <RedirectUrl refused={redirectRefused} />
        </li>
        <li>{wt("buildbase.three")}</li>
        <li>{wt("buildbase.methods")}</li>
        <li>{wt("buildbase.four")}</li>
      </ol>
    </div>
  );
}

function BuildBaseHelp() {
  return (
    <StuckPanel
      items={[
        {
          title: wt("buildbase.help.refused.title"),
          body: <p>{wt("buildbase.help.refused.text")}</p>,
        },
        { title: wt("buildbase.help.org.title"), body: <p>{wt("buildbase.help.org.text")}</p> },
        {
          title: wt("buildbase.help.secret.title"),
          body: <p>{wt("buildbase.help.secret.text")}</p>,
        },
      ]}
    >
      <p className="ui-small ce-wizard__secure">{wt("buildbase.secure")}</p>
    </StuckPanel>
  );
}

export function BuildBaseStep({ access, status, saved, ready, onSaved }: BuildBaseStepProps) {
  const [redirectRefused, setRedirectRefused] = useState(false);
  // Saved with the setup code: the app reloads its configuration before sign-in.
  const savedWithCode = saved && !ready && access?.via === "token";
  let body;
  if (savedWithCode)
    body = (
      <div className="ce-wizard__section">
        <Check>{wt("buildbase.saved")}</Check>
        <p className="ui-body ce-wizard__muted">{wt("buildbase.savedText")}</p>
      </div>
    );
  else if (access === null) body = <Check>{wt("buildbase.saved")}</Check>;
  else
    body = (
      <>
        <BuildBaseForm
          access={access}
          saved={status?.buildbase ?? null}
          onSaved={onSaved}
          onRedirectRefused={setRedirectRefused}
        />
        {status?.appOrigins == null ? null : (
          <details className="ce-wizard__more">
            <summary>{wt("buildbase.origins.title")}</summary>
            <OriginsStep access={access} origins={status.appOrigins} onSaved={onSaved} />
          </details>
        )}
      </>
    );
  return (
    <StepBody title={wt("buildbase.title")} text={wt("buildbase.text")} help={<BuildBaseHelp />}>
      {savedWithCode || access === null ? null : <ConsoleSteps redirectRefused={redirectRefused} />}
      {body}
    </StepBody>
  );
}
