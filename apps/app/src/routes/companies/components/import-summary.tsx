/** What an import adds and skips, before it is saved (the preview) or after (the result). */
import { StatusChip } from "@ce/ui";
import { cow } from "./messages.ts";
import type { ImportSkip } from "../queries.ts";
import { SkippedRows } from "./skipped-rows.tsx";

export interface ImportCounts {
  readonly rows: number;
  readonly companies: number;
  readonly contacts: number;
  readonly skipped: readonly ImportSkip[];
}

export function ImportSummary({ counts, done }: { counts: ImportCounts; done: boolean }) {
  return (
    <section className="ce-import__step" aria-label={cow("companies.summary.label")}>
      <ul className="ce-import__counts">
        <li>
          <StatusChip tone="positive">
            {cow(done ? "companies.summary.companiesAdded" : "companies.summary.companies", {
              count: counts.companies,
            })}
          </StatusChip>
        </li>
        <li>
          <StatusChip tone="positive">
            {cow(done ? "companies.summary.contactsAdded" : "companies.summary.contacts", {
              count: counts.contacts,
            })}
          </StatusChip>
        </li>
        <li>
          <StatusChip tone={counts.skipped.length === 0 ? "neutral" : "caution"}>
            {cow("companies.summary.skipped", { count: counts.skipped.length })}
          </StatusChip>
        </li>
      </ul>
      <p className="ui-small">{cow("companies.summary.rows", { rows: counts.rows })}</p>
      <SkippedRows skipped={counts.skipped} />
    </section>
  );
}
