/** A company or import request that failed: what the API said, with the reference to quote. */
import type { ApiError } from "@ce/client";
import { Notice } from "@ce/ui";
import { t, type MessageKey } from "../../../messages/index.ts";

const KNOWN: Readonly<Record<string, MessageKey>> = {
  "auth.forbidden": "companies.forbidden",
  "company.not_found": "companies.notFound",
  "import.csv_unreadable": "companies.import.unreadable",
  "import.too_many_rows": "companies.import.tooManyRows",
  "import.too_many_columns": "companies.import.tooManyColumns",
  "import.no_domain_column": "companies.import.noDomainColumn",
  "import.bad_mapping": "companies.import.badMapping",
  "resource.conflict": "companies.import.conflict",
};

export function Problem({ error }: { error: ApiError | null | undefined }) {
  if (error === null || error === undefined) return null;
  const known = KNOWN[error.code];
  return (
    <Notice tone="caution" title={t("companies.problemTitle")} role="alert">
      {known === undefined ? error.message : t(known)}
      {error.correlationId === null ? null : (
        <span className="ce-app-reference">
          {t("errors.reference", { id: error.correlationId })}
        </span>
      )}
    </Notice>
  );
}
