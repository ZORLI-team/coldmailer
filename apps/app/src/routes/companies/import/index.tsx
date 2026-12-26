/**
 * `/companies/import` (F-036 screens: Companies: import; T-047): a CSV file
 * or a pasted domain list becomes companies ready for research. The file is
 * read, the column mapping guessed from its headers and shown with a few
 * values of each column for the person to correct, and a summary says what
 * will be added and what skipped, with each reason, before anything is
 * saved (design/system/components/FileDrop). Importing then shows what was
 * added.
 */
import { Button, Loading, Notice } from "@ce/ui";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { APP_ROUTES } from "@ce/core/app-routes";
import { CAMPAIGNS_LAUNCH } from "@ce/core/permissions";
import { useHolds } from "../../../lib/access.ts";
import { t } from "../../../messages/index.ts";
import { AgentFill } from "../../../components/guide/agent-fill.tsx";
import { gt } from "../../../components/guide/messages.ts";
import { PageHeader } from "../../../components/layout/page-header.tsx";
import { cow } from "../components/messages.ts";
import { useCompaniesStyles } from "../../../styles/screens/companies.ts";
import { ImportSummary } from "../components/import-summary.tsx";
import { MappingFields } from "../components/mapping-fields.tsx";
import { ApiProblem } from "../../../components/problem/api-problem.tsx";
import { SourceStep, type SourceKind } from "../components/source-step.tsx";
import {
  useImportSteps,
  type ImportInput,
  type ImportMapping,
  type ImportPreview,
} from "../queries.ts";

export const Route = createFileRoute("/companies/import/")({
  component: ImportScreen,
});

function ImportScreen() {
  useCompaniesStyles();
  const steps = useImportSteps();
  const [kind, setKind] = useState<SourceKind>("csv");
  const [input, setInput] = useState<ImportInput | null>(null);
  // The last check that answered stays on the page while the next one runs, or if it fails.
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const mayImport = useHolds(CAMPAIGNS_LAUNCH) !== false;
  const result = steps.run.data;
  const busy = steps.preview.isPending || steps.run.isPending;

  const check = (next: ImportInput) => {
    setInput(next);
    steps.run.reset();
    steps.preview.mutate({ body: next }, { onSuccess: setPreview });
  };
  const restart = () => {
    setInput(null);
    setPreview(null);
    steps.preview.reset();
    steps.run.reset();
  };
  const mapping: ImportMapping | null = preview?.mapping ?? null;
  const back = <Link to={APP_ROUTES.companies}>{cow("companies.back")}</Link>;

  if (result !== undefined)
    return (
      <div className="ce-app-page">
        <PageHeader back={back} title={cow("companies.import.title")} />
        <Notice title={cow("companies.done.title")} role="status">
          {cow("companies.done.text", {
            companies: result.companiesAdded,
            contacts: result.contactsAdded,
          })}
        </Notice>
        <ImportSummary
          done
          counts={{
            rows: result.rows,
            companies: result.companiesAdded,
            contacts: result.contactsAdded,
            skipped: result.skipped,
          }}
        />
        <div className="ce-app-form__actions">
          <Button onClick={restart}>{cow("companies.done.again")}</Button>
          <Button asChild variant="primary">
            <Link to={APP_ROUTES.companies}>{cow("companies.done.view")}</Link>
          </Button>
        </div>
      </div>
    );

  if (!mayImport)
    return (
      <div className="ce-app-page">
        <PageHeader back={back} title={cow("companies.import.title")} />
        <Notice>{t("companies.forbidden")}</Notice>
      </div>
    );

  return (
    <div className="ce-app-page">
      <PageHeader
        back={back}
        title={cow("companies.import.title")}
        text={cow("companies.import.text")}
        actions={<AgentFill prompt={gt("for.companies")} />}
      />
      <div className="ce-import">
        <SourceStep
          kind={kind}
          onKind={(next) => {
            setKind(next);
            restart();
          }}
          busy={busy}
          onFile={({ text, fileName }) => {
            setPreview(null);
            check({ source: "csv", csv: text, fileName });
          }}
          onDomains={(domains) => {
            setPreview(null);
            check({ source: "domains", domains });
          }}
        />
        <ApiProblem area="companies" error={steps.preview.error ?? steps.run.error} />
        {input?.source === "csv" && input.fileName !== null && input.fileName !== undefined ? (
          <p className="ui-small">{cow("companies.import.file", { name: input.fileName })}</p>
        ) : null}
        {input?.source === "csv" && preview !== null && mapping !== null ? (
          <MappingFields
            preview={preview}
            mapping={mapping}
            disabled={busy}
            onChange={(next) => {
              check({ ...input, mapping: next });
            }}
          />
        ) : null}
        {steps.preview.isPending && preview === null ? (
          <Loading shape="list" label={cow("companies.import.checking")} />
        ) : null}
        {preview === null || input === null ? null : (
          <>
            <ImportSummary done={false} counts={preview} />
            <div className="ce-app-form__actions">
              <Button onClick={restart} disabled={busy}>
                {cow("companies.import.cancel")}
              </Button>
              <Button
                busy={busy}
                variant="primary"
                disabled={busy || (preview.companies === 0 && preview.contacts === 0)}
                onClick={() => {
                  steps.run.mutate({
                    body: input.source === "csv" ? { ...input, mapping: preview.mapping } : input,
                  });
                }}
              >
                {preview.companies === 0
                  ? cow("companies.import.runPeople", { count: preview.contacts })
                  : cow("companies.import.run", { count: preview.companies })}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
