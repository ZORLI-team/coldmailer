/**
 * "Import do-not-contact list" (AC-F048-4, AC-F042-3): runs the CRM's
 * do-not-contact import and says how many domains it added, or why it could
 * not run (no token or turned off, the token refused, the CRM unreachable).
 */
import type { ApiError } from "@ce/client";
import { Button, Notice } from "@ce/ui";
import { t, type MessageKey } from "../../../../messages/index.ts";
import type { CrmImportResult } from "../queries.ts";

const KNOWN: Readonly<Record<string, MessageKey>> = {
  "auth.forbidden": "crm.dnc.forbidden",
  "crm.not_enabled": "crm.dnc.notEnabled",
  "crm.key_refused": "crm.dnc.keyRefused",
  "crm.unavailable": "crm.dnc.unavailable",
  "crm.bad_answer": "crm.dnc.badAnswer",
};

export interface ImportDncProps {
  /** The CRM's name, as people know it. */
  name: string;
  running: boolean;
  result: CrmImportResult | undefined;
  error: ApiError | null;
  onImport: () => void;
}

function Outcome({ result, error }: Pick<ImportDncProps, "result" | "error">) {
  if (error !== null) {
    const known = KNOWN[error.code];
    return (
      <Notice tone="caution" title={t("crm.dnc.failed")} role="alert">
        {known === undefined ? error.message : t(known)}
        {error.correlationId === null ? null : (
          <span className="ce-app-reference">
            {t("errors.reference", { id: error.correlationId })}
          </span>
        )}
      </Notice>
    );
  }
  if (result === undefined) return null;
  return (
    <Notice title={t("crm.dnc.done")} role="status">
      {t("crm.dnc.result", { ...result })}
    </Notice>
  );
}

export function ImportDnc({ name, running, result, error, onImport }: ImportDncProps) {
  return (
    <section className="ce-app-settings" aria-label={t("crm.dnc.heading")}>
      <h2 className="ui-title">{t("crm.dnc.heading")}</h2>
      <p className="ui-body">{t("crm.dnc.text", { name })}</p>
      <span className="ce-app-form__actions">
        <Button disabled={running} onClick={onImport}>
          {t("crm.dnc.import")}
        </Button>
      </span>
      <Outcome result={result} error={error} />
    </section>
  );
}
