/**
 * "Import do-not-contact list" (AC-F048-4, AC-F042-3): runs the CRM's
 * do-not-contact import and says how many domains it added (and when the
 * CRM held more than one import takes), or why it could not run (no token or turned off, the token refused, the CRM unreachable).
 */
import type { ApiError } from "@ce/client";
import { Button, Notice } from "@ce/ui";
import { ApiProblem } from "../../../../components/problem/api-problem.tsx";
import { crw } from "./messages.ts";
import type { CrmImportResult } from "../queries.ts";

export interface ImportDncProps {
  /** The CRM's name, as people know it. */
  name: string;
  running: boolean;
  result: CrmImportResult | undefined;
  error: ApiError | null;
  onImport: () => void;
}

function Outcome({ result, error }: Pick<ImportDncProps, "result" | "error">) {
  if (error !== null) return <ApiProblem area="crmDnc" error={error} />;
  if (result === undefined) return null;
  return (
    <Notice title={crw("crm.dnc.done")} role="status">
      {crw("crm.dnc.result", {
        added: result.added,
        alreadyListed: result.alreadyListed,
        invalid: result.invalid,
      })}
      {result.truncated ? ` ${crw("crm.dnc.truncated")}` : null}
    </Notice>
  );
}

export function ImportDnc({ name, running, result, error, onImport }: ImportDncProps) {
  return (
    <section className="ce-app-settings" aria-label={crw("crm.dnc.heading")}>
      <h2 className="ui-title">{crw("crm.dnc.heading")}</h2>
      <p className="ui-body">{crw("crm.dnc.text", { name })}</p>
      <span className="ce-app-form__actions">
        <Button disabled={running} onClick={onImport}>
          {crw("crm.dnc.import")}
        </Button>
      </span>
      <Outcome result={result} error={error} />
    </section>
  );
}
