/**
 * What an import added and skipped. A large one goes on in the background
 * (CR-232): this shows how far it is, and leaving the page does not stop it.
 */
import { Button, Notice } from "@ce/ui";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { formatCount } from "../../../lib/format.ts";
import { useImportProgress, type ImportResult } from "../queries.ts";
import { ImportSummary } from "./import-summary.tsx";
import { cow } from "./messages.ts";
import { UndoImport } from "./undo-import.tsx";

function Outcome({ result }: { result: ImportResult }) {
  if (result.status === "running")
    return (
      <Notice title={cow("companies.running.title")} role="status">
        {cow("companies.running.text", {
          done: formatCount(result.rowsDone),
          rows: formatCount(result.rows),
        })}
      </Notice>
    );
  if (result.status === "failed")
    return (
      <Notice tone="caution" title={cow("companies.failed.title")} role="alert">
        {cow("companies.failed.text", {
          done: formatCount(result.rowsDone),
          rows: formatCount(result.rows),
        })}
      </Notice>
    );
  return (
    <Notice title={cow("companies.done.title")} role="status">
      {cow("companies.done.text", {
        companies: result.companiesAdded,
        contacts: result.contactsAdded,
      })}
    </Notice>
  );
}

export function ImportResultScreen({
  started,
  back,
  onAgain,
}: {
  started: ImportResult;
  back: ReactNode;
  onAgain: () => void;
}) {
  const result = useImportProgress(started);
  return (
    <div className="ce-app-page">
      <PageHeader back={back} title={cow("companies.import.title")} />
      <Outcome result={result} />
      <ImportSummary
        done
        counts={{
          rows: result.rows,
          companies: result.companiesAdded,
          contacts: result.contactsAdded,
          skipped: result.skipped,
          skippedCount: result.skippedCount,
        }}
      />
      <div className="ce-app-form__actions">
        <UndoImport result={result} />
        <Button onClick={onAgain}>{cow("companies.done.again")}</Button>
        <Button asChild variant="primary">
          <Link to={APP_ROUTES.companies}>{cow("companies.done.view")}</Link>
        </Button>
      </div>
    </div>
  );
}
