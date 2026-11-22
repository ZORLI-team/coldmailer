/**
 * Step 2, the vault key (T-091, D-024): the vault check the setup status
 * carries (MASTER_KEY is set, well formed and opens the vault, AC-F008-4),
 * and when it fails, exactly how to set MASTER_KEY as a secret, never a
 * plain-text variable, with Check again.
 */
import type { ApiError } from "@ce/client";
import { Button, Notice } from "@ce/ui";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { WorkerName } from "./code-step.tsx";
import { Check, StepBody, StuckPanel, withNode } from "./frame.tsx";
import { wt } from "./messages.ts";

/** How to make a key on one's own machine (docs/self-hosting/README.md, step 5). */
const MAKE_KEY = "openssl rand -base64 32";

export interface VaultStepProps {
  ok: boolean;
  /** What the API said is wrong, once the setup code opened the full status. */
  detail: string | null;
  worker: string | null;
  checking: boolean;
  error: ApiError | null;
  onCheck: () => void;
}

export function VaultStep({ ok, detail, worker, checking, error, onCheck }: VaultStepProps) {
  return (
    <StepBody
      title={wt("vault.title")}
      text={wt("vault.text")}
      help={
        <StuckPanel
          items={[
            { title: wt("vault.help.type.title"), body: <p>{wt("vault.help.type.text")}</p> },
            { title: wt("vault.help.change.title"), body: <p>{wt("vault.help.change.text")}</p> },
          ]}
        />
      }
    >
      {ok ? (
        <div className="ce-wizard__section">
          <Check>{wt("vault.ok")}</Check>
          <p className="ui-body ce-wizard__muted">{wt("vault.okText")}</p>
        </div>
      ) : (
        <>
          <Notice tone="caution" title={wt("vault.problem")} role="alert">
            {detail === null ? null : wt("vault.detail", { message: detail })}
          </Notice>
          <section className="ce-wizard__panel" aria-labelledby="ce-wizard-vault-how">
            <h2 id="ce-wizard-vault-how" className="ui-heading">
              {wt("vault.how.title")}
            </h2>
            <ol className="ui-body">
              <li>
                {wt("vault.how.one")} <code>{MAKE_KEY}</code>
              </li>
              <li>{withNode(wt("vault.how.two"), "worker", <WorkerName name={worker} />)}</li>
              <li>{wt("vault.how.three")}</li>
              <li>{wt("vault.how.four")}</li>
            </ol>
            <div className="ce-app-form__actions">
              <Button disabled={checking} onClick={onCheck}>
                {checking ? wt("vault.busy") : wt("vault.check")}
              </Button>
            </div>
            <ApiProblem area="setup" error={error} />
          </section>
        </>
      )}
    </StepBody>
  );
}
